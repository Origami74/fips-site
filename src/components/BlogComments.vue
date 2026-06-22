<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import type { Filter, NostrEvent } from 'nostr-tools'
import { nip19 } from 'nostr-tools'
import {
  getEventStore,
  subscribe,
  FIPS_PUBKEY,
  COMMENT_KIND,
  NOTE_KIND,
  CONTACTS_KIND,
  PROFILE_KIND,
  articleAddress,
  articleNaddr,
  eventNevent,
  parseProfile,
  followsOf,
} from '../blog/nostr'

const props = defineProps<{ event: NostrEvent }>()

type Unsubscribable = { unsubscribe: () => void }
const subs: Unsubscribable[] = []
const store = getEventStore()

// Each ref mirrors a reactive store.timeline. As relay subscriptions push
// events into the store, these re-emit, and every computed below recomputes —
// so the comment list and its 2-degree author filter fill in live.
const contactEvents = ref<NostrEvent[]>([]) // kind 3 (follow graph edges)
const directEvents = ref<NostrEvent[]>([]) // kind 1111 rooted on the article
const noteEvents = ref<NostrEvent[]>([]) // kind 1 / 1111 (quote-posts + replies)
const profileEvents = ref<NostrEvent[]>([]) // kind 0 (author metadata)
const settled = ref(false) // grace period elapsed → show empty state

const addr = computed(() => articleAddress(props.event))
const naddr = computed(() => articleNaddr(props.event))
// "Write a comment" hands off to a Nostr web client against the article naddr.
const commentUrl = computed(() => `https://nostr.eu/${naddr.value}`)

// Latest contact list per author.
const contactsByAuthor = computed(() => {
  const m = new Map<string, NostrEvent>()
  for (const ev of contactEvents.value) {
    const cur = m.get(ev.pubkey)
    if (!cur || ev.created_at > cur.created_at) m.set(ev.pubkey, ev)
  }
  return m
})

// Degree-1: who the FIPS account follows.
const degree1 = computed(() => {
  const fips = contactsByAuthor.value.get(FIPS_PUBKEY)
  return fips ? followsOf(fips) : []
})

// Authors within 2 hops of FIPS: itself, its follows, and their follows. Grows
// reactively as each contact list streams in.
const allowed = computed(() => {
  const s = new Set<string>([FIPS_PUBKEY])
  for (const pk of degree1.value) s.add(pk)
  for (const pk of degree1.value) {
    const contacts = contactsByAuthor.value.get(pk)
    if (contacts) for (const f of followsOf(contacts)) s.add(f)
  }
  return s
})

// FIPS kind-1 notes that quote/reference this article (via an `a` or `q` tag).
const quoteNoteIds = computed(() => {
  const ids = new Set<string>()
  for (const ev of noteEvents.value) {
    if (ev.kind !== NOTE_KIND || ev.pubkey !== FIPS_PUBKEY) continue
    if (ev.tags.some((t) => (t[0] === 'a' || t[0] === 'q') && t[1] === addr.value))
      ids.add(ev.id)
  }
  return ids
})

// Replies under those quote-posts (legacy `#e` and NIP-22 `#E`).
const replyEvents = computed(() => {
  if (!quoteNoteIds.value.size) return [] as NostrEvent[]
  return noteEvents.value.filter((ev) =>
    ev.tags.some(
      (t) => (t[0] === 'e' || t[0] === 'E') && quoteNoteIds.value.has(t[1]),
    ),
  )
})

// The rendered feed: direct comments + quote-post replies, de-duped, limited
// to the 2-degree author set, newest first.
const comments = computed(() => {
  const byId = new Map<string, NostrEvent>()
  for (const ev of [...directEvents.value, ...replyEvents.value]) {
    if (quoteNoteIds.value.has(ev.id)) continue
    if (allowed.value.has(ev.pubkey)) byId.set(ev.id, ev)
  }
  return [...byId.values()].sort((a, b) => b.created_at - a.created_at)
})

const profiles = computed(() => {
  const m = new Map<string, { name?: string; picture?: string }>()
  for (const ev of profileEvents.value) m.set(ev.pubkey, parseProfile(ev))
  return m
})

function profileFor(pubkey: string) {
  return profiles.value.get(pubkey)
}
function displayName(pubkey: string) {
  return profileFor(pubkey)?.name || nip19.npubEncode(pubkey).slice(0, 12) + '…'
}
function dateLabel(ev: NostrEvent) {
  return new Date(ev.created_at * 1000).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}
function commentUrlFor(ev: NostrEvent) {
  return `https://nostr.eu/${eventNevent(ev)}`
}

// Bind a reactive store.timeline read into a ref.
function bind(filter: Filter, target: typeof contactEvents) {
  subs.push(store.timeline(filter).subscribe((l: NostrEvent[]) => (target.value = l)))
}

// --- reactive subscription fan-out: open new relay subscriptions as the graph
// expands, so degree-2 contact lists, replies, and profiles all stream in
// without any blocking round-trip. ---

const reqContacts = new Set<string>([FIPS_PUBKEY])
watch(degree1, (list) => {
  const missing = list.filter((pk) => !reqContacts.has(pk))
  if (!missing.length) return
  missing.forEach((pk) => reqContacts.add(pk))
  subs.push(subscribe({ kinds: [CONTACTS_KIND], authors: missing }))
})

const reqReplies = new Set<string>()
watch(quoteNoteIds, (ids) => {
  const missing = [...ids].filter((id) => !reqReplies.has(id))
  if (!missing.length) return
  missing.forEach((id) => reqReplies.add(id))
  subs.push(subscribe({ kinds: [NOTE_KIND, COMMENT_KIND], '#e': missing }))
  subs.push(subscribe({ kinds: [COMMENT_KIND], '#E': missing }))
})

const reqProfiles = new Set<string>()
watch(comments, (list) => {
  const missing = list.map((c) => c.pubkey).filter((pk) => !reqProfiles.has(pk))
  if (!missing.length) return
  missing.forEach((pk) => reqProfiles.add(pk))
  subs.push(subscribe({ kinds: [PROFILE_KIND], authors: missing }))
})

onMounted(() => {
  const a = addr.value
  // Live relay subscriptions — the only writers into the store.
  subs.push(subscribe({ kinds: [COMMENT_KIND], '#a': [a] }))
  subs.push(subscribe({ kinds: [CONTACTS_KIND], authors: [FIPS_PUBKEY] }))
  subs.push(subscribe({ kinds: [NOTE_KIND], authors: [FIPS_PUBKEY], '#a': [a] }))
  subs.push(subscribe({ kinds: [NOTE_KIND], authors: [FIPS_PUBKEY], '#q': [a] }))

  // Reactive store reads.
  bind({ kinds: [CONTACTS_KIND] }, contactEvents)
  bind({ kinds: [COMMENT_KIND], '#a': [a] }, directEvents)
  bind({ kinds: [NOTE_KIND, COMMENT_KIND] }, noteEvents)
  bind({ kinds: [PROFILE_KIND] }, profileEvents)

  setTimeout(() => (settled.value = true), 6000)
})

onBeforeUnmount(() => {
  for (const s of subs) s.unsubscribe()
})
</script>

<template>
  <section class="comments">
    <header class="comments-head">
      <h2 class="comments-title">
        Comments
        <span v-if="comments.length" class="count mono">{{ comments.length }}</span>
      </h2>
      <a class="comment-btn mono" :href="commentUrl" target="_blank" rel="noopener">
        Write a comment ↗
      </a>
    </header>

    <p class="comments-note mono">
      Showing comments from accounts within 2 hops of the FIPS account.
    </p>

    <div v-if="comments.length" class="comment-list">
      <article v-for="c in comments" :key="c.id" class="comment">
        <div class="comment-meta">
          <img
            v-if="profileFor(c.pubkey)?.picture"
            class="avatar"
            :src="profileFor(c.pubkey)?.picture"
            :alt="displayName(c.pubkey)"
            loading="lazy"
          />
          <span v-else class="avatar avatar-fallback" aria-hidden="true"></span>
          <span class="author">{{ displayName(c.pubkey) }}</span>
          <span class="dot" aria-hidden="true">·</span>
          <span class="date mono">{{ dateLabel(c) }}</span>
          <a
            class="comment-link mono"
            :href="commentUrlFor(c)"
            target="_blank"
            rel="noopener"
            >view ↗</a
          >
        </div>
        <p class="comment-body">{{ c.content }}</p>
      </article>
    </div>

    <p v-else-if="!settled" class="comments-empty mono">Loading comments…</p>
    <p v-else class="comments-empty mono">
      No comments from the FIPS account's network yet.
    </p>
  </section>
</template>

<style scoped>
.mono {
  font-family: var(--font-mono);
}
.comments {
  margin-top: var(--space-xl);
  padding-top: var(--space-lg);
  border-top: 1px solid var(--border-subtle);
}
.comments-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-md);
  flex-wrap: wrap;
}
.comments-title {
  font-family: var(--font-mono);
  font-size: 1.25rem;
  font-weight: 700;
  margin: 0;
  display: flex;
  align-items: center;
  gap: var(--space-sm);
}
.count {
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--color-app-border);
  border: 1px solid var(--color-app-border);
  border-radius: 999px;
  padding: 1px 9px;
}
.comment-btn {
  font-size: 0.8125rem;
  color: var(--text-primary);
  padding: 6px 14px;
  border-radius: 6px;
  border: 1px solid var(--color-app-border);
  background: rgba(64, 160, 96, 0.08);
  transition: background 0.15s, transform 0.15s;
}
.comment-btn:hover {
  background: rgba(64, 160, 96, 0.16);
  transform: translateY(-1px);
}
.comments-note {
  font-size: 0.6875rem;
  color: var(--text-muted);
  letter-spacing: 0.03em;
  margin: var(--space-sm) 0 var(--space-lg);
}

.comment-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
}
.comment {
  padding: var(--space-md);
  border: 1px solid var(--border-subtle);
  border-radius: 10px;
  background: var(--bg-surface);
}
.comment-meta {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  font-size: 0.8125rem;
  margin-bottom: var(--space-sm);
  flex-wrap: wrap;
}
.avatar {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  object-fit: cover;
  background: var(--bg-surface-alt);
  flex-shrink: 0;
}
.avatar-fallback {
  border: 1px solid var(--border-subtle);
}
.author {
  font-family: var(--font-mono);
  font-weight: 600;
  color: var(--text-primary);
}
.dot {
  color: var(--text-muted);
}
.date {
  color: var(--text-muted);
  font-size: 0.75rem;
}
.comment-link {
  margin-left: auto;
  font-size: 0.75rem;
  color: var(--text-muted);
}
.comment-link:hover {
  color: var(--color-app-border);
}
.comment-body {
  margin: 0;
  color: var(--text-secondary);
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}

.comments-empty {
  color: var(--text-muted);
  font-size: 0.875rem;
  padding: var(--space-md) 0;
}
</style>

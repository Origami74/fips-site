<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import type { NostrEvent } from 'nostr-tools'
import { nip19 } from 'nostr-tools'
import { onlyEvents } from 'applesauce-relay'
import {
  getEventStore,
  getPool,
  RELAYS,
  COMMENT_KIND,
  NOTE_KIND,
  articleAddress,
  articleNaddr,
  eventNevent,
  loadAllowedAuthors,
  findFipsQuoteNotes,
  parseProfile,
} from '../blog/nostr'

const props = defineProps<{ event: NostrEvent }>()

type Unsubscribable = { unsubscribe: () => void }
const subs: Unsubscribable[] = []

const store = getEventStore()
const allowed = ref<Set<string>>(new Set())
const isLoading = ref(true)

// Comments arrive from a few filters: NIP-22 (kind 1111) rooted on the article
// address, plus replies to FIPS's kind-1 quote-posts (legacy `#e` and NIP-22
// `#E`). Each filter feeds its own ref; `comments` merges, de-dupes, filters
// to the 2-degree author set, and sorts newest-first.
const directComments = ref<NostrEvent[]>([]) // 1111 #a <article>
const replyComments = ref<NostrEvent[]>([]) // 1 / 1111 #e <quote-note>
const replyRootComments = ref<NostrEvent[]>([]) // 1111 #E <quote-note>
const profiles = ref<Map<string, { name?: string; picture?: string }>>(new Map())

const naddr = computed(() => articleNaddr(props.event))
// "Write a comment" hands off to a Nostr web client to compose against the
// article's naddr.
const commentUrl = computed(() => `https://nostr.eu/${naddr.value}`)

const comments = computed(() => {
  const byId = new Map<string, NostrEvent>()
  for (const ev of [
    ...directComments.value,
    ...replyComments.value,
    ...replyRootComments.value,
  ]) {
    if (allowed.value.has(ev.pubkey)) byId.set(ev.id, ev)
  }
  return [...byId.values()].sort((a, b) => b.created_at - a.created_at)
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

function feed(filter: Parameters<typeof store.timeline>[0]) {
  // Open a live relay subscription (writes into the store) and read the
  // matching timeline back out of the store.
  subs.push(
    getPool()
      .subscription(RELAYS, filter)
      .pipe(onlyEvents())
      .subscribe((ev: NostrEvent) => store.add(ev)),
  )
  return store.timeline(filter)
}

// Pull metadata for comment authors as they appear, so we can show names and
// avatars instead of raw npubs.
const requestedProfiles = new Set<string>()
function requestProfiles(pubkeys: string[]) {
  const missing = pubkeys.filter((pk) => !requestedProfiles.has(pk))
  if (!missing.length) return
  missing.forEach((pk) => requestedProfiles.add(pk))
  subs.push(
    getPool()
      .subscription(RELAYS, { kinds: [0], authors: missing })
      .pipe(onlyEvents())
      .subscribe((ev: NostrEvent) => store.add(ev)),
  )
}

watch(comments, (list) => requestProfiles(list.map((c) => c.pubkey)))

onMounted(async () => {
  const addr = articleAddress(props.event)

  // Direct NIP-22 comments on the article.
  subs.push(
    feed({ kinds: [COMMENT_KIND], '#a': [addr] }).subscribe((l: NostrEvent[]) => {
      directComments.value = l
    }),
  )

  // Profile map, kept in sync with whatever kind-0 events are in the store.
  subs.push(
    store.timeline({ kinds: [0] }).subscribe((l: NostrEvent[]) => {
      const m = new Map<string, { name?: string; picture?: string }>()
      for (const ev of l) m.set(ev.pubkey, parseProfile(ev))
      profiles.value = m
    }),
  )

  allowed.value = await loadAllowedAuthors()

  // Replies under FIPS's kind-1 notes that quote this article.
  const qids = await findFipsQuoteNotes(props.event)
  if (qids.length) {
    subs.push(
      feed({ kinds: [NOTE_KIND, COMMENT_KIND], '#e': qids }).subscribe(
        (l: NostrEvent[]) => {
          replyComments.value = l.filter((e) => !qids.includes(e.id))
        },
      ),
    )
    subs.push(
      feed({ kinds: [COMMENT_KIND], '#E': qids }).subscribe((l: NostrEvent[]) => {
        replyRootComments.value = l
      }),
    )
  }

  // Give the relays a moment, then drop the loading state regardless.
  setTimeout(() => {
    isLoading.value = false
  }, 5000)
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

    <p v-else-if="isLoading" class="comments-empty mono">Loading comments…</p>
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

<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import type { NostrEvent } from 'nostr-tools'
import BlogCard from '../components/BlogCard.vue'
import BlogPost from '../components/BlogPost.vue'
import {
  getEventStore,
  subscribeArticles,
  ARTICLE_KIND,
  FIPS_PUBKEY,
  publishedAt,
  articleKey,
  tagValues,
} from '../blog/nostr'

// The FIPS account publishes two kinds of long-form events: actual blog posts
// and curation entries tagged #awesome that power awesome.fips.network. Keep
// the blog to genuine posts by dropping the #awesome ones.
function isBlogPost(ev: NostrEvent): boolean {
  return !tagValues(ev, 't').some((t) => t.toLowerCase() === 'awesome')
}

// After this long with an empty cache and nothing from the network, drop the
// skeleton and show the empty state instead of shimmering forever.
const EMPTY_AFTER_MS = 8000

const posts = ref<NostrEvent[]>([])
const isLoading = ref(true)
const route = ref(typeof window !== 'undefined' ? window.location.hash : '')

type Unsubscribable = { unsubscribe: () => void }
let timelineSub: Unsubscribable | null = null
let relaySub: Unsubscribable | null = null
let emptyTimer: ReturnType<typeof setTimeout> | null = null

function onHashChange() {
  route.value = window.location.hash
  if (/^#read=/.test(route.value)) window.scrollTo(0, 0)
}

// #read=<d-tag|id> selects an article; anything else shows the list.
const readKey = computed(() => {
  const m = route.value.match(/^#read=(.+)$/)
  return m ? decodeURIComponent(m[1]) : null
})

const current = computed<NostrEvent | null>(() => {
  if (!readKey.value) return null
  return (
    posts.value.find(
      (ev) => articleKey(ev) === readKey.value || ev.id === readKey.value,
    ) ?? null
  )
})

onMounted(() => {
  const store = getEventStore()
  // The EventStore dedupes addressable articles and emits the cached set
  // immediately, then re-emits as the relay subscription feeds it. We sort by
  // NIP-23 published_at so the newest post is always first.
  timelineSub = store
    .timeline({ kinds: [ARTICLE_KIND], authors: [FIPS_PUBKEY] })
    .subscribe((list: NostrEvent[]) => {
      posts.value = list
        .filter(isBlogPost)
        .sort((a, b) => publishedAt(b) - publishedAt(a))
      if (posts.value.length) isLoading.value = false
    })
  relaySub = subscribeArticles()
  emptyTimer = setTimeout(() => {
    isLoading.value = false
  }, EMPTY_AFTER_MS)
  window.addEventListener('hashchange', onHashChange)
})

onBeforeUnmount(() => {
  timelineSub?.unsubscribe()
  relaySub?.unsubscribe()
  if (emptyTimer) clearTimeout(emptyTimer)
  window.removeEventListener('hashchange', onHashChange)
})
</script>

<template>
  <BlogPost v-if="current" :event="current" />

  <section v-else class="blog">
    <div class="container">
      <header class="blog-head">
        <p class="section-eyebrow">blog</p>
        <h1 class="blog-title">FIPS Blog</h1>
        <p class="blog-tagline">
          Read about releases, new features, and what's happening across the
          FIPS mesh — straight from the FIPS account.
        </p>
      </header>

      <!-- Loading: skeleton cards mirror the real grid so it doesn't reflow. -->
      <div v-if="isLoading" class="grid" role="status" aria-live="polite">
        <div v-for="n in 6" :key="n" class="skeleton-card">
          <div class="skel-media"></div>
          <div class="skel-body">
            <div class="skel-line skel-meta"></div>
            <div class="skel-line skel-title"></div>
            <div class="skel-line"></div>
            <div class="skel-line skel-short"></div>
          </div>
        </div>
      </div>

      <template v-else>
        <!-- Deep link to a post that hasn't surfaced on our relays. -->
        <div v-if="readKey" class="empty">
          <p class="section-eyebrow">not found</p>
          <p>No post matches <code>{{ readKey }}</code> in the current set.</p>
          <p><a class="text-link" href="#">← all posts</a></p>
        </div>

        <div v-else-if="posts.length" class="grid">
          <BlogCard v-for="ev in posts" :key="ev.id" :event="ev" />
        </div>

        <div v-else class="empty">
          <p class="section-eyebrow">no posts yet</p>
          <p>
            No long-form posts from the FIPS account have surfaced on the relays
            we queried.
          </p>
        </div>
      </template>
    </div>
  </section>
</template>

<style scoped>
.blog {
  padding: calc(var(--header-height) + var(--space-xl)) 0 var(--space-2xl);
  min-height: 60vh;
}
.blog-head {
  margin-bottom: var(--space-xl);
}
.blog-title {
  font-family: var(--font-mono);
  font-weight: 700;
  font-size: clamp(2rem, 5vw, 3rem);
  letter-spacing: -0.02em;
  line-height: 1.1;
  margin: var(--space-sm) 0 var(--space-md);
}
.blog-tagline {
  color: var(--text-secondary);
  max-width: 560px;
  font-size: 1.0625rem;
  line-height: 1.6;
  margin: 0;
}

.grid {
  display: flex;
  flex-direction: column;
  gap: var(--space-lg);
}

.empty {
  padding: var(--space-xl) var(--space-lg);
  text-align: center;
  color: var(--text-muted);
  border: 1px dashed var(--border-subtle);
  border-radius: 10px;
  background: var(--bg-surface-alt);
}
.empty .section-eyebrow {
  margin-bottom: var(--space-sm);
}
.empty code {
  color: var(--accent-gold);
}
.text-link {
  color: var(--color-app-border);
}
.text-link:hover {
  text-decoration: underline;
}

/* Loading skeletons */
.skeleton-card {
  display: flex;
  flex-direction: row;
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: 10px;
  overflow: hidden;
}
.skel-media {
  flex: 0 0 260px;
  align-self: stretch;
  min-height: 150px;
}
.skel-body {
  padding: var(--space-lg);
  display: flex;
  flex-direction: column;
  gap: 10px;
  flex: 1;
}
@media (max-width: 640px) {
  .skeleton-card {
    flex-direction: column;
  }
  .skel-media {
    flex-basis: auto;
    aspect-ratio: 16 / 9;
  }
}
.skel-line,
.skel-media {
  background: linear-gradient(
    90deg,
    var(--bg-surface-alt) 0%,
    rgba(255, 255, 255, 0.05) 50%,
    var(--bg-surface-alt) 100%
  );
  background-size: 200% 100%;
  animation: shimmer 1.5s ease-in-out infinite;
}
.skel-line {
  height: 12px;
  border-radius: 4px;
}
.skel-meta {
  width: 30%;
  height: 9px;
}
.skel-title {
  width: 80%;
  height: 16px;
  margin-top: 4px;
}
.skel-short {
  width: 60%;
}
@keyframes shimmer {
  0% {
    background-position: 100% 0;
  }
  100% {
    background-position: -100% 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .skel-line,
  .skel-media {
    animation: none;
  }
}
</style>

<script setup lang="ts">
import { computed } from 'vue'
import { marked } from 'marked'
import type { NostrEvent } from 'nostr-tools'
import BlogComments from './BlogComments.vue'
import { tagValue, tagValues, publishedAt } from '../blog/nostr'

const props = defineProps<{ event: NostrEvent }>()

// GFM, no forced line breaks. Content is authored by the FIPS account
// (signed by a known pubkey), so we render it directly. If third-party
// content is ever surfaced here, run it through DOMPurify first.
marked.setOptions({ gfm: true, breaks: false })

const title = computed(() => tagValue(props.event, 'title') || 'Untitled')
const summary = computed(() => tagValue(props.event, 'summary') || '')
const image = computed(() => tagValue(props.event, 'image'))

const STRUCTURAL_TOPICS = new Set(['awesome', 'fips'])
const topics = computed(() =>
  tagValues(props.event, 't').filter(
    (t) => !STRUCTURAL_TOPICS.has(t.toLowerCase()) && !/^w=-?\d+$/.test(t),
  ),
)

const dateLabel = computed(() => {
  const sec = publishedAt(props.event)
  if (!sec) return ''
  return new Date(sec * 1000).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
})

const njumpUrl = computed(() => `https://njump.me/${props.event.id}`)
const renderedHtml = computed(() => marked.parse(props.event.content || ''))
</script>

<template>
  <article class="detail">
    <div class="container detail-container">
      <a class="back-link mono" href="#" aria-label="Back to blog">← all posts</a>

      <header class="detail-head">
        <div v-if="dateLabel" class="detail-meta mono">{{ dateLabel }}</div>
        <h1 class="detail-title">{{ title }}</h1>
        <p v-if="summary" class="detail-summary">{{ summary }}</p>
        <div v-if="topics.length" class="detail-tags">
          <span v-for="t in topics" :key="t" class="tag mono">#{{ t }}</span>
        </div>
      </header>

      <figure v-if="image" class="detail-hero">
        <img :src="image" :alt="title" loading="lazy" />
      </figure>

      <!-- eslint-disable-next-line vue/no-v-html -->
      <div class="prose" v-html="renderedHtml"></div>

      <BlogComments :event="event" />

      <footer class="detail-foot">
        <a class="foot-link bordered mono" :href="njumpUrl" target="_blank" rel="noopener">
          View on Nostr ↗
        </a>
        <a class="foot-link mono" href="#">← all posts</a>
      </footer>
    </div>
  </article>
</template>

<style scoped>
.mono {
  font-family: var(--font-mono);
}
.detail {
  padding: calc(var(--header-height) + var(--space-xl)) 0 var(--space-2xl);
}
.detail-container {
  max-width: 740px;
}
.back-link {
  display: inline-block;
  font-size: 0.75rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--text-muted);
  margin-bottom: var(--space-lg);
}
.back-link:hover {
  color: var(--color-app-border);
}

.detail-head {
  margin-bottom: var(--space-lg);
}
.detail-meta {
  font-size: 0.75rem;
  color: var(--text-muted);
  margin-bottom: var(--space-md);
}
.detail-title {
  font-family: var(--font-mono);
  font-weight: 700;
  font-size: clamp(1.75rem, 4vw, 2.5rem);
  letter-spacing: -0.02em;
  line-height: 1.15;
  margin: 0 0 var(--space-md);
}
.detail-summary {
  margin: 0 0 var(--space-md);
  color: var(--text-secondary);
  font-size: 1.125rem;
  line-height: 1.5;
}
.detail-tags {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.tag {
  font-size: 0.6875rem;
  color: var(--text-muted);
  border: 1px solid var(--border-subtle);
  background: var(--bg-surface-alt);
  padding: 2px 8px;
  border-radius: 999px;
}

.detail-hero {
  margin: 0 0 var(--space-lg);
  border: 1px solid var(--border-subtle);
  border-radius: 10px;
  overflow: hidden;
  background: var(--bg-surface-alt);
}
.detail-hero img {
  display: block;
  width: 100%;
  height: auto;
}

.prose {
  font-size: 1.0625rem;
  line-height: 1.7;
  color: var(--text-secondary);
}
.prose :deep(h1),
.prose :deep(h2),
.prose :deep(h3),
.prose :deep(h4) {
  font-family: var(--font-mono);
  color: var(--text-primary);
  letter-spacing: -0.01em;
  margin: var(--space-lg) 0 var(--space-sm);
  line-height: 1.25;
}
.prose :deep(h1) {
  font-size: 1.625rem;
  margin-top: 0;
}
.prose :deep(h2) {
  font-size: 1.25rem;
  padding-top: var(--space-sm);
  border-top: 1px solid var(--border-subtle);
}
.prose :deep(h3) {
  font-size: 1.0625rem;
  color: var(--color-app-border);
}
.prose :deep(p) {
  margin: var(--space-sm) 0 var(--space-md);
}
.prose :deep(a) {
  color: var(--color-app-border);
  text-decoration: underline;
  text-underline-offset: 0.15em;
}
.prose :deep(strong) {
  color: var(--text-primary);
}
.prose :deep(ul),
.prose :deep(ol) {
  padding-left: 1.4em;
  margin: var(--space-sm) 0 var(--space-md);
}
.prose :deep(li) {
  margin: 0.25em 0;
}
.prose :deep(li::marker) {
  color: var(--color-app-border);
}
.prose :deep(blockquote) {
  margin: var(--space-md) 0;
  padding: 0.5em 1em;
  border-left: 3px solid var(--color-app-border);
  background: rgba(64, 160, 96, 0.06);
  color: var(--text-primary);
  font-style: italic;
}
.prose :deep(code) {
  font-family: var(--font-mono);
  font-size: 0.9em;
  background: var(--bg-surface-alt);
  border: 1px solid var(--border-subtle);
  border-radius: 4px;
  padding: 1px 6px;
  color: var(--color-app-border);
}
.prose :deep(pre) {
  margin: var(--space-md) 0;
  padding: var(--space-md);
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: 8px;
  overflow-x: auto;
  font-size: 0.875rem;
  line-height: 1.55;
}
.prose :deep(pre code) {
  border: 0;
  background: transparent;
  padding: 0;
  color: var(--text-primary);
}
.prose :deep(img) {
  max-width: 100%;
  height: auto;
  border-radius: 8px;
}
.prose :deep(hr) {
  border: 0;
  border-top: 1px solid var(--border-subtle);
  margin: var(--space-lg) 0;
}

.detail-foot {
  display: flex;
  gap: var(--space-md);
  margin-top: var(--space-xl);
  padding-top: var(--space-lg);
  border-top: 1px solid var(--border-subtle);
  flex-wrap: wrap;
}
.foot-link {
  font-size: 0.8125rem;
  color: var(--text-secondary);
  padding: 6px 12px;
  border-radius: 5px;
  border: 1px solid transparent;
  transition: all 0.15s;
}
.foot-link.bordered {
  border-color: var(--border-subtle);
}
.foot-link:hover {
  color: var(--text-primary);
  border-color: var(--border-medium);
  background: rgba(255, 255, 255, 0.04);
}
</style>

<script setup lang="ts">
import { computed } from 'vue'
import type { NostrEvent } from 'nostr-tools'
import { tagValue, tagValues, publishedAt, articleKey } from '../blog/nostr'

const props = defineProps<{ event: NostrEvent }>()

const title = computed(() => tagValue(props.event, 'title') || 'Untitled')
const summary = computed(() => tagValue(props.event, 'summary') || '')
const image = computed(() => tagValue(props.event, 'image'))

const dateLabel = computed(() => {
  const sec = publishedAt(props.event)
  if (!sec) return ''
  return new Date(sec * 1000).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
})

// Free-form topic hashtags only — drop the structural NIP-23 d-tag isn't a
// `t` tag, but the awesome.fips curation tags can ride along, so hide those.
const STRUCTURAL_TOPICS = new Set(['awesome', 'fips'])
const topics = computed(() =>
  tagValues(props.event, 't').filter(
    (t) => !STRUCTURAL_TOPICS.has(t.toLowerCase()) && !/^w=-?\d+$/.test(t),
  ),
)

const href = computed(() => `#read=${encodeURIComponent(articleKey(props.event))}`)
</script>

<template>
  <article class="card">
    <a class="card-media" :href="href" :aria-label="title">
      <img v-if="image" :src="image" :alt="title" loading="lazy" />
      <div v-else class="card-media-fallback">
        <span class="mono">FIPS</span>
      </div>
    </a>
    <div class="card-body">
      <div v-if="dateLabel" class="card-meta mono">{{ dateLabel }}</div>
      <h3 class="card-title">
        <a :href="href">{{ title }}</a>
      </h3>
      <p v-if="summary" class="card-summary">{{ summary }}</p>
      <div v-if="topics.length" class="card-tags">
        <span v-for="t in topics" :key="t" class="tag mono">#{{ t }}</span>
      </div>
    </div>
  </article>
</template>

<!-- Wide, full-width rows: media on the left, text on the right. -->


<style scoped>
.card {
  display: flex;
  flex-direction: row;
  width: 100%;
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: 10px;
  overflow: hidden;
  transition: border-color 0.18s ease, transform 0.18s ease;
}
.card:hover {
  border-color: var(--color-app-border);
  transform: translateY(-2px);
}

.card-media {
  display: block;
  flex: 0 0 260px;
  width: 260px;
  align-self: stretch;
  background: var(--bg-surface-alt);
  overflow: hidden;
  border-right: 1px solid var(--border-subtle);
}
.card-media img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  transition: transform 0.4s ease;
}
.card:hover .card-media img {
  transform: scale(1.03);
}
.card-media-fallback {
  width: 100%;
  height: 100%;
  min-height: 140px;
  display: grid;
  place-items: center;
  color: var(--color-app-border);
  font-size: 1.25rem;
  letter-spacing: 0.3em;
  background:
    radial-gradient(circle at 50% 50%, rgba(64, 160, 96, 0.08), transparent 70%);
}

.card-body {
  padding: var(--space-lg);
  display: flex;
  flex-direction: column;
  gap: 10px;
  flex: 1;
  min-width: 0;
}
.card-title {
  font-size: 1.25rem;
}

@media (max-width: 640px) {
  .card {
    flex-direction: column;
  }
  .card-media {
    flex-basis: auto;
    width: 100%;
    aspect-ratio: 16 / 9;
    border-right: none;
    border-bottom: 1px solid var(--border-subtle);
  }
  .card-body {
    padding: var(--space-md);
  }
  .card-title {
    font-size: 1.0625rem;
  }
}
.mono {
  font-family: var(--font-mono);
}
.card-meta {
  font-size: 0.75rem;
  color: var(--text-muted);
}
.card-title {
  font-family: var(--font-mono);
  font-weight: 600;
  font-size: 1.0625rem;
  line-height: 1.3;
  margin: 0;
  letter-spacing: -0.01em;
}
.card-title a {
  color: var(--text-primary);
}
.card-title a:hover {
  color: var(--color-app-border);
}
.card-summary {
  margin: 0;
  color: var(--text-secondary);
  font-size: 0.9375rem;
  line-height: 1.55;
}
.card-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: auto;
  padding-top: 4px;
}
.tag {
  font-size: 0.6875rem;
  color: var(--text-muted);
  border: 1px solid var(--border-subtle);
  background: var(--bg-surface-alt);
  padding: 2px 8px;
  border-radius: 999px;
}
</style>

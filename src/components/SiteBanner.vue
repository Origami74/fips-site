<template>
  <div v-if="visible" class="site-banner" role="region" aria-label="Announcement">
    <a class="banner-link" href="https://soveng.com/#apply" target="_blank" rel="noopener">
      <span class="dot" aria-hidden="true"></span>
      <span class="banner-text">Join us March 2027 for 21 days of FIPS on Madeira</span>
      <span class="arrow" aria-hidden="true">→</span>
    </a>
    <button class="banner-close" type="button" aria-label="Dismiss announcement" @click="dismiss">
      <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
        <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
      </svg>
    </button>
  </div>
</template>

<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from 'vue'

// Banner hides from Feb 1, 2027 00:00 (visitor's local time) onward.
const EXPIRES = new Date(2027, 1, 1)
const DISMISS_KEY = 'fips-banner-madeira-2027-dismissed'

// Decided on the client only: the site is pre-rendered (vite-ssg), so a
// build-time check would bake the banner into the HTML regardless of date.
const visible = ref(false)

function setOffset(on: boolean) {
  document.documentElement.classList.toggle('has-site-banner', on)
}

function dismiss() {
  visible.value = false
  setOffset(false)
  try { localStorage.setItem(DISMISS_KEY, '1') } catch { /* storage blocked */ }
}

onMounted(() => {
  let dismissed = false
  try { dismissed = localStorage.getItem(DISMISS_KEY) === '1' } catch { /* storage blocked */ }
  if (!dismissed && Date.now() < EXPIRES.getTime()) {
    visible.value = true
    setOffset(true)
  }
})

onBeforeUnmount(() => setOffset(false))
</script>

<style>
/* Global: reserve space for the fixed banner and push the fixed header down. */
html.has-site-banner {
  --banner-height: 36px;
}
@media (max-width: 600px) {
  html.has-site-banner {
    --banner-height: 48px; /* two lines: text wraps instead of truncating */
  }
}
</style>

<style scoped>
.site-banner {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: 210;
  height: var(--banner-height, 36px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 44px; /* room for the close button on both sides keeps text centred */
  background:
    linear-gradient(90deg, rgba(64, 128, 192, 0) 0%, rgba(64, 128, 192, 0.18) 50%, rgba(64, 128, 192, 0) 100%),
    var(--color-tun);
  border-bottom: 1px solid rgba(64, 128, 192, 0.45);
}

.banner-link {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  font-family: var(--font-mono);
  font-size: 0.8125rem;
  color: #a8d4ff;
  text-decoration: none;
  transition: color 0.2s;
}

.banner-link:hover {
  color: #d6ebff;
}

.banner-text {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dot {
  flex-shrink: 0;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--color-tun-border);
  box-shadow: 0 0 8px var(--color-tun-border);
}

.arrow {
  flex-shrink: 0;
  transition: transform 0.2s ease;
}

.banner-link:hover .arrow {
  transform: translateX(3px);
}

.banner-close {
  position: absolute;
  right: 8px;
  top: 50%;
  transform: translateY(-50%);
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: none;
  border-radius: 4px;
  background: none;
  color: #7aa8d8;
  cursor: pointer;
  transition: color 0.2s, background-color 0.2s;
}

.banner-close:hover {
  color: #d6ebff;
  background-color: rgba(255, 255, 255, 0.06);
}

@media (max-width: 600px) {
  .site-banner {
    justify-content: flex-start;
    padding: 0 44px 0 var(--space-md);
  }
  .banner-link {
    font-size: 0.75rem;
    line-height: 1.35;
    gap: 8px;
  }
  .banner-text {
    white-space: normal;
  }
}
</style>

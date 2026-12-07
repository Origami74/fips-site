<template>
  <div id="app">
    <SiteBanner />
    <SiteHeader />
    <main id="main-content">
      <router-view />
    </main>
    <SiteFooter />

    <!-- Demo: floating variant in the bottom-right corner. -->
    <airplane-ready variant="floating" position="bottom-right"></airplane-ready>
  </div>
</template>

<script setup lang="ts">
import SiteBanner from './components/SiteBanner.vue'
import SiteHeader from './components/SiteHeader.vue'
import SiteFooter from './components/SiteFooter.vue'
</script>

<style>
@import './style/variables.css';
@import './style/base.css';
</style>

<style scoped>
#app {
  min-height: 100vh;
  padding-top: var(--banner-height, 0px);
  display: flex;
  flex-direction: column;
}

#main-content {
  flex: 1;
}
</style>
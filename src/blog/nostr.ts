// Blog data layer — reads the FIPS account's long-form articles (NIP-23,
// kind 30023) straight from Nostr relays in the browser.
//
// Built on applesauce v6: one in-memory EventStore for the whole app, fed by
// live RelayPool subscriptions. Everything is a stream — relay subscriptions
// push events into the store, and the UI reads back reactive `store.timeline`
// observables that re-emit as events arrive. Nothing blocks on EOSE.
//
// This module is imported lazily from BlogPage's onMounted so it never runs
// during the static (vite-ssg) prerender, where there's no WebSocket.

import { EventStore } from 'applesauce-core'
import { RelayPool, onlyEvents } from 'applesauce-relay'
import { nip19 } from 'nostr-tools'
import type { Filter, NostrEvent } from 'nostr-tools'

// The FIPS organisation account. Same npub the awesome.fips.network site reads.
export const FIPS_NPUB =
  'npub1y0gja7r4re0wyelmvdqa03qmjs62rwvcd8szzt4nf4t2hd43969qj000ly'
export const FIPS_PUBKEY = nip19.decode(FIPS_NPUB).data as string

// NIP-23 long-form content.
export const ARTICLE_KIND = 30023
// NIP-22 long-form comment.
export const COMMENT_KIND = 1111
// NIP-01 short text note (used for FIPS quote-posts and their replies).
export const NOTE_KIND = 1
// NIP-02 contact list — the edges of the social graph.
export const CONTACTS_KIND = 3
// NIP-01 profile metadata.
export const PROFILE_KIND = 0

// A small, high-uptime relay set. Public aggregators are enough to surface
// the account's articles without needing the full NIP-65 outbox dance.
export const RELAYS = [
  'wss://relay.damus.io',
  'wss://nos.lol',
  'wss://relay.primal.net',
  'wss://relay.nostr.band',
]
// Relay hints embedded in shareable pointers (naddr / nevent). Kept short.
const HINT_RELAYS = RELAYS.slice(0, 2)

// Singletons — one EventStore and one pool per app (applesauce hard rule:
// a second store wouldn't see writes from the first).
let eventStore: EventStore | null = null
let pool: RelayPool | null = null

export function getEventStore(): EventStore {
  if (!eventStore) eventStore = new EventStore()
  return eventStore
}

export function getPool(): RelayPool {
  if (!pool) pool = new RelayPool()
  return pool
}

// Open a live relay subscription for a filter and pump every event into the
// store. Returns the RxJS subscription so the caller can tear it down. The
// store keeps cached events either way, so re-mounting paints from cache while
// a fresh subscription streams in. This is the one and only way data enters
// the store — readers consume `store.timeline(...)` reactively.
export function subscribe(filter: Filter | Filter[]) {
  const store = getEventStore()
  return getPool()
    .subscription(RELAYS, filter)
    .pipe(onlyEvents())
    .subscribe((event: NostrEvent) => store.add(event))
}

// Convenience wrapper for the article timeline subscription.
export function subscribeArticles() {
  return subscribe({ kinds: [ARTICLE_KIND], authors: [FIPS_PUBKEY] })
}

// --- tag helpers, shared by the card and detail views ---

export function tagValue(ev: NostrEvent, name: string): string | null {
  return ev.tags.find((t) => t[0] === name)?.[1] ?? null
}

export function tagValues(ev: NostrEvent, name: string): string[] {
  return ev.tags.filter((t) => t[0] === name).map((t) => t[1])
}

// NIP-23 publish time, falling back to the event's created_at.
export function publishedAt(ev: NostrEvent): number {
  const raw = tagValue(ev, 'published_at')
  const n = raw ? Number(raw) : ev.created_at
  return Number.isFinite(n) ? n : 0
}

// Stable per-article identifier: the NIP-23 d-tag, or the event id as a
// fallback. Used for the #read= deep-link hash.
export function articleKey(ev: NostrEvent): string {
  return tagValue(ev, 'd') ?? ev.id
}

// The addressable coordinate of an article: 30023:<pubkey>:<d>. This is what
// NIP-22 comments reference via their `a` tag.
export function articleAddress(ev: NostrEvent): string {
  return `${ARTICLE_KIND}:${ev.pubkey}:${tagValue(ev, 'd') ?? ''}`
}

// The set of pubkeys a contact-list (kind 3) event follows.
export function followsOf(ev: NostrEvent): string[] {
  return tagValues(ev, 'p')
}

// Parse the displayable bits out of a kind-0 metadata event.
export function parseProfile(ev: NostrEvent): { name?: string; picture?: string } {
  try {
    const j = JSON.parse(ev.content)
    return { name: j.display_name || j.displayName || j.name, picture: j.picture }
  } catch {
    return {}
  }
}

// --- shareable pointers (consumed by a Nostr web client, e.g. nostr.eu) ---

// naddr for an article — the target of the "write a comment" button.
export function articleNaddr(ev: NostrEvent): string {
  return nip19.naddrEncode({
    identifier: tagValue(ev, 'd') ?? '',
    pubkey: ev.pubkey,
    kind: ARTICLE_KIND,
    relays: HINT_RELAYS,
  })
}

// nevent for any event (a comment) — the target of a comment's "view" link.
export function eventNevent(ev: NostrEvent): string {
  return nip19.neventEncode({
    id: ev.id,
    author: ev.pubkey,
    kind: ev.kind,
    relays: HINT_RELAYS,
  })
}

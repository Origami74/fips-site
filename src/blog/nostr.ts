// Blog data layer — reads the FIPS account's long-form articles (NIP-23,
// kind 30023) straight from Nostr relays in the browser.
//
// Built on applesauce v6: one in-memory EventStore for the whole app, fed by
// a RelayPool subscription. The EventStore dedupes addressable events by
// (kind, pubkey, d) and keeps only the newest version, so the blog timeline
// is automatically deduped and sorted newest-first.
//
// This module is imported lazily from BlogPage's onMounted so it never runs
// during the static (vite-ssg) prerender, where there's no WebSocket.

import { EventStore } from 'applesauce-core'
import { RelayPool, onlyEvents } from 'applesauce-relay'
import { lastValueFrom, toArray, timeout, catchError, of } from 'rxjs'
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
const CONTACTS_KIND = 3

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

// One-shot read: collect every event for a filter until EOSE (or an 8s
// timeout), then resolve. Used for the contact-list crawl, where we want a
// settled snapshot rather than a live stream.
export async function queryOnce(filter: Filter): Promise<NostrEvent[]> {
  return lastValueFrom(
    getPool()
      .request(RELAYS, filter)
      .pipe(
        onlyEvents(),
        toArray(),
        timeout({ first: 8000 }),
        catchError(() => of<NostrEvent[]>([])),
      ),
  )
}

// Open a relay subscription for the FIPS account's articles and pump every
// event into the store. Returns the RxJS subscription so the caller can tear
// it down on unmount; the EventStore keeps the cached events either way, so
// re-mounting paints instantly from cache while a fresh query runs.
export function subscribeArticles() {
  const store = getEventStore()
  return getPool()
    .subscription(RELAYS, { kinds: [ARTICLE_KIND], authors: [FIPS_PUBKEY] })
    .pipe(onlyEvents())
    .subscribe((event: NostrEvent) => store.add(event))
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

// FIPS kind-1 notes that quote/reference this article (via an `a` or `q` tag
// pointing at the article's address). Returns their event ids so we can pull
// in the replies posted underneath them. One-shot — these rarely change.
export async function findFipsQuoteNotes(article: NostrEvent): Promise<string[]> {
  const addr = articleAddress(article)
  const [byA, byQ] = await Promise.all([
    queryOnce({ kinds: [NOTE_KIND], authors: [FIPS_PUBKEY], '#a': [addr] }),
    queryOnce({ kinds: [NOTE_KIND], authors: [FIPS_PUBKEY], '#q': [addr] }),
  ])
  const ids = new Set<string>()
  for (const ev of [...byA, ...byQ]) ids.add(ev.id)
  return [...ids]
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

// --- social graph: authors within 2 degrees of the FIPS account ---

// Latest contact list per author → the set of pubkeys they follow.
function followsFrom(events: NostrEvent[]): Set<string> {
  const latestByAuthor = new Map<string, NostrEvent>()
  for (const ev of events) {
    const cur = latestByAuthor.get(ev.pubkey)
    if (!cur || ev.created_at > cur.created_at) latestByAuthor.set(ev.pubkey, ev)
  }
  const follows = new Set<string>()
  for (const ev of latestByAuthor.values()) {
    for (const t of ev.tags) if (t[0] === 'p' && t[1]) follows.add(t[1])
  }
  return follows
}

// Crawling every follow-of-a-follow can fan out badly; cap the first-degree
// set we expand so one over-following account can't explode the query.
const MAX_DEGREE1_EXPAND = 250

let allowedAuthorsPromise: Promise<Set<string>> | null = null

// The set of pubkeys within 2 hops of FIPS on the follow graph: FIPS itself
// (degree 0), who it follows (degree 1), and who they follow (degree 2).
// Used to filter the comment feed down to a trusted neighbourhood. Cached for
// the session — the graph barely moves between page views.
export function loadAllowedAuthors(): Promise<Set<string>> {
  if (allowedAuthorsPromise) return allowedAuthorsPromise
  allowedAuthorsPromise = (async () => {
    const allowed = new Set<string>([FIPS_PUBKEY])

    const d1 = followsFrom(
      await queryOnce({ kinds: [CONTACTS_KIND], authors: [FIPS_PUBKEY] }),
    )
    for (const pk of d1) allowed.add(pk)

    const expand = [...d1].slice(0, MAX_DEGREE1_EXPAND)
    if (expand.length) {
      const d2 = followsFrom(
        await queryOnce({ kinds: [CONTACTS_KIND], authors: expand }),
      )
      for (const pk of d2) allowed.add(pk)
    }
    return allowed
  })()
  return allowedAuthorsPromise
}

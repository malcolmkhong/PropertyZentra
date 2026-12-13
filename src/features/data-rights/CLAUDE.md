# src/features/data-rights/
> L2 | Parent: src/CLAUDE.md

Member PDPA self-service core. `index.ts` owns the export snapshot builder and the deletion request flow. Every Prisma read is anchored to the resolved session-user id; the export reads only profile, saves, alerts, own chats/messages/summaries, own memory facts and consent rows, and never selects auth secrets or provider tokens. The deletion flow is request-only: it suspends the account, records the request in the AUDIT SystemLog and an admin notification, and leaves all production data for an admin/offline purge. No other user's leads, enquiries, or messages are touched.

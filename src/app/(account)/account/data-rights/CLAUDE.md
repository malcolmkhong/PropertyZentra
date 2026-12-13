# account/data-rights/
> L2 | Parent: src/app/(account)/account/CLAUDE.md

Member PDPA self-service screen. `page.tsx` guards the session and renders one client island. `_components/data-rights-panel.tsx` downloads the JSON export from `/api/account/data-export` and posts the typed `DELETE MY DATA` confirmation to `/api/account/delete`. The page never deletes data itself; the request flow lives in the API layer.

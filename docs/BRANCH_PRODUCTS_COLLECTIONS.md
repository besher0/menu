# Branch products and restaurant collections

Products keep their existing single basePrice. Existing and imported products default to all branches, including future branches. A restricted product must select at least one branch belonging to its restaurant. The new relation stores no price. Deleting a branch removes its assignments; products restricted to deleted branches are not made global.

The public menu, category counts, detail page and WhatsApp order use the selected branch. Existing branch slug QR links are redirected to the equivalent selectedBranch ID. Branch-specific carts remain separate. Collections are managed by SUPER_ADMIN and have an immutable slug, optional logo/cover image URL, active state and ordered branch members. Each collection has a public /g/:slug link and downloadable SVG QR. Only active restaurants/branches appear publicly.

Before deploying to production:
- Back up the database.
- Run npm ci, npm run prisma:generate, npm run typecheck, npm run test -w @menu/api, npm run build.
- Deploy migration with npx prisma migrate deploy --schema apps/api/prisma/schema.prisma using the correct DATABASE_URL.
- Verify old printed QR, root restaurant selector, single branch redirect, distinct branch menus, unavailable item ordering, collection QR, inactive collection and disabled restaurant/branch. Use a separate preview database before production migration.

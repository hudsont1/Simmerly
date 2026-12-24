# Security Specification — Mise Weekly Meal-Prep & Recipe Planner

## 1. Data Invariants
1. Every document lives under `/users/{userId}` and carries an immutable `ownerId` equal to both `{userId}` and `request.auth.uid`.
2. Unauthenticated users and users with `email_verified != true` cannot read or write any Firestore document.
3. No PII (`email`, `phone`, `address`) is stored in user profile documents.
4. A `mealSlot` cannot be created referencing a `recipeId` that does not exist in `/users/{userId}/recipes/{recipeId}`.
5. Every string field enforces strict `.size()` bounds and IDs match `^[a-zA-Z0-9_\-]+$`.
6. Every array field enforces strict `.size() <= MAX` bounds and checks element type at index 0 when non-empty.
7. Every timestamp field (`createdAt`, `updatedAt`) is validated against `request.time`; `createdAt` and `ownerId` are immutable after creation.
8. Every `update` action restricts changed fields via `incoming().diff(existing()).affectedKeys().hasOnly(...)` and runs the full `isValid[Entity](incoming())` check.
9. Every `allow list` explicitly checks `resource.data.ownerId == request.auth.uid` inside the bound user path.

## 2. The "Dirty Dozen" Payloads (All Must Return PERMISSION_DENIED)
1. **Cross-Tenant Read/Write**: Authenticated user `alice` attempts to read/create `/users/bob/recipes/r1`.
2. **Owner Spoofing**: User `alice` creates `/users/alice/recipes/r1` with `{ ownerId: "bob", ... }`.
3. **Unverified Email**: User with `email_verified: false` attempts to write any document.
4. **Shadow Field Injection**: Create recipe with extra field `{ isAdmin: true }` or `{ verified: true }`.
5. **Owner Mutation**: Update recipe attempting to change `ownerId` or `createdAt`.
6. **ID Poisoning**: Create recipe with a 200-character or invalid-character ID (`"../bad id"`).
7. **Orphaned Meal Slot**: Create `/users/alice/mealSlots/s1` referencing a nonexistent `recipeId: "missing"`.
8. **Invalid Serving Bounds**: Create or update a meal slot with `servings: 0`, `servings: -2`, or `servings: 999`.
9. **Array Bomb**: Create a recipe with `ingredients` array of 200 elements or `tags` of 50 elements.
10. **Forged Timestamp**: Create a recipe with `createdAt` set to a client-chosen past date instead of `request.time`.
11. **Value Poisoning**: Update `customGroceries` setting `name` to a boolean or a 10KB string.
12. **Blanket List Attack**: Attempt to list `/users/alice/recipes` as user `bob` without ownership.

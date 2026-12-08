# Phone checklist: test build for the 2026-12-07 batch (HANDOFF §63)

Android version code 20 (Play internal testing) and the next iOS TestFlight
build. Test payments only (Stripe test mode). Tick what works; note anything
that doesn't, with a screenshot.

## Before you start
- [ ] Both apps install and open to the Cotto logo, then Browse.
- [ ] Sign in with your normal account (not as a guest).

## Push notifications (group 6)
- [ ] After sign-in the phone asks "Allow notifications?". Say **Allow**.
- [ ] Account > **Notifications** opens. Each sound plays when you tap it.
- [ ] Pick a sound, place a test order on one phone as a customer, and mark
      it Accepted / Ready from the kitchen side. The customer phone gets a
      notification with the chosen sound, even with the app closed.
- [ ] Tapping the notification opens that order.
- [ ] Send a message on the order: the other person gets a notification;
      tapping it opens the conversation's order.
- [ ] Driver phone, on duty: a delivery order turning Ready sends a
      "New delivery job" notification; tapping it opens Deliveries.
- [ ] Set Order updates to **Off**: the next status change sends nothing.
- [ ] Sign out: that phone stops getting your notifications.

## Item choices (group 5)
- [ ] Kitchen side: Edit a dish > add a group from a template (e.g. Spice
      level, Sides); groups fold up and open.
- [ ] Customer: the dish screen shows the choices; the price on "Add to cart"
      changes with upcharges; required choices must be picked.
- [ ] Special instructions box takes up to 140 characters.
- [ ] Cart, kitchen order screen, order tracking and the receipt email show
      the choices. Driver screens show only item names.

## Earlier groups (1-4)
- [ ] Taglines in italics on Browse, Favorites and storefronts.
- [ ] Food tags on kitchens; Browse **Filters** sheet (vendor type, food
      type) works and Clear all resets it.
- [ ] Saved delivery addresses: add, pick at checkout, delete.

## Rotation (group 7)
- [ ] Turn the phone sideways on each tab (Browse, Orders, Favorites, Cart,
      Account, and Kitchen / Deliveries if you have them): nothing is hidden
      under the notch or the side buttons; dark strips at the sides are
      expected.
- [ ] Tab bar sideways: the same red/cream buttons with the label inside,
      no gaps, normal height.
- [ ] A dish with photos sideways: the photo is shorter, swiping between
      photos still lands on one photo at a time.
- [ ] Browse > Filters sideways: the sheet turns with the phone.
- [ ] Turn back upright: everything looks as before.
- [ ] If you can borrow one: an iPad or an unfolded foldable shows the
      tab bar with no empty gap, labels inside the buttons.

## Release-build check (Android)
- [ ] Notifications arrive on Android at all (this confirms the release
      build kept the notification code).

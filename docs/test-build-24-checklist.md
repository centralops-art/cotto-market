# Phone checklist: iOS 24 / Android vc 21 (HANDOFF §67, §68)

TestFlight build 24 and Play internal version code 21. Test payments only
(Stripe test mode). Tick what works; note anything that doesn't, with a
screenshot. Do every item on both phones unless it says otherwise.

## Before you start
- [ ] The app installs and opens to the Cotto logo, then Browse (Android:
      opening past the logo is the release-build check for the new icon font).

## Back and Favorite buttons (§67, #166)
- [ ] A dish screen: Back shows a full arrow icon, centred in the pill, the
      same height as on the other phone.
- [ ] Favorite shows an outline star; tapping it fills the star and reads
      "Favorited" in the kitchen's colour.
- [ ] Back looks the same on a storefront, order tracking, Saved addresses,
      Notifications, and the kitchen menu / payments screens.
- [ ] No icon "pops in" late the first time a screen opens.

## Browse rows (§68)
- [ ] First open after installing: the phone asks for location. Say **Allow**.
- [ ] Rows show in this order (rows with no kitchens are hidden): Near Me,
      Food Trucks, Farmers Market, Home Cooks, Pop Ups.
- [ ] Near Me holds only kitchens within 25 miles, nearest first; each type
      row is nearest first too.
- [ ] Swiping a row snaps the next card to the centre; the previous and next
      cards peek in at both edges. Cards look like before (cream, photo,
      tagline, city, food tags).
- [ ] Tapping a card opens that storefront; searching still narrows every row.
- [ ] Edit Filters (type, food type, location, distance) narrows every row.
- [ ] First swipe of Home Cooks shows the cottage food notice (once only).
- [ ] Turn location off for Cotto in Settings, reopen Browse: rows use your
      default saved address. With no saved address either, the first row
      reads "All Kitchens" and rows are A-Z.
- [ ] Sideways phone (and a tablet or foldable, if you have one): cards stay
      a sensible width and still centre.

## Deliveries map (§67, driver phone, on duty)
- [ ] Place a delivery order on the other phone and mark it Ready. The
      Available tab shows a map above the list with an orange pickup pin.
- [ ] Tapping the pin draws a blue route line to a blue drop-off pin, and a
      card shows payout, route miles and minutes, and Claim.
- [ ] The drop-off pin is near the customer, not on the house (approximate
      until claimed).
- [ ] Claim from the map card: the job leaves the map and appears in My Queue
      with the full address.
- [ ] A bundle shows one pin per kitchen; its route runs through each kitchen
      to the drop-off.
- [ ] Dragging on the map moves the map, not the page; Hide map / Show map
      works.
- [ ] Android: the map isn't blank (a blank map means the Google Maps key or
      SHA-1, §59).

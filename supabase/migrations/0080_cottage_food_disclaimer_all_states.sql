-- 0080: Cottage Food disclaimer for every state (HANDOFF §58 group 1).
--
-- 0057's text named Illinois (the Illinois Department of Public Health and
-- the Illinois Cottage Food Operation Law). Kitchens can now be in any open
-- state (§54 B), and the founder decided on one text for all states
-- (§54 B answer 2). New wording supplied by the founder 2026-12-05.
--
-- Plain text, not markdown: vendor signup (cottage-food-step.tsx), the
-- customer disclaimer popup (cottage-food-disclaimer-modal.tsx) and the
-- website browse page (apps/web/browse.js) show it as plain text. Paragraphs
-- are separated by a blank line, like the Delivery Partner Agreement (0062).
-- Server-driven, so it reaches builds already in testers' hands.

update public.system_settings
set cottage_food_disclaimer_md =
  'Some products sold on Cotto Market are made in home kitchens under the cottage food or food freedom laws of the state where the vendor operates. Home kitchens are generally not inspected by state or local health departments.' || E'\n\n' ||
  'Requirements for cottage food vary by state, and each vendor is responsible for following the laws that apply to them. Cotto Market does not independently verify the safety, quality, or legal compliance of any vendor''s products.' || E'\n\n' ||
  'Customers with food allergies or dietary restrictions should review ingredient and allergen information carefully before ordering.'
where id = 1;

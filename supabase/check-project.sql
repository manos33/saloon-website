-- Read only. Check the project reference in the dashboard URL before proceeding.
select
  to_regclass('public.menu_items') is not null as menu,
  to_regclass('public.menu_subcategories') is not null as menu_v3,
  to_regclass('saloon.collections') is not null as collections,
  to_regclass('saloon.staff') is not null as staff,
  to_regprocedure('public.saloon_studio(text,uuid,integer,jsonb)') is not null as menu_editor,
  exists(select from storage.buckets where id='menu-images') as image_bucket,
  to_regclass('saloon.activity') is not null as staff_activity,
  to_regprocedure('public.manage_booking(uuid,text,jsonb)') is not null as booking_tools,
  to_regprocedure('public.reservation_calendar(uuid,date)') is not null as calendar,
  to_regclass('public.reservations') is not null as bookings,
  to_regclass('public.reservation_operators') is not null as booking_access,
  to_regprocedure('public.record_reservation_delivery(text,text,timestamp with time zone)') is not null as delivery_tracking;

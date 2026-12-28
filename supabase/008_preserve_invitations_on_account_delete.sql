-- Keep invitation records when the account that sent an invitation is deleted.
alter table public.invitations
  drop constraint if exists invitations_invited_by_fkey;

alter table public.invitations
  add constraint invitations_invited_by_fkey
  foreign key (invited_by)
  references public.profiles(id)
  on delete set null;

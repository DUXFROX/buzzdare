-- =============================================================================
-- Buzzdare — milestone 7: forget phones that no longer take notifications
--
-- Expo answers each push with a "ticket" (accepted, or an error such as
-- DeviceNotRegistered when the app was removed or notifications were turned
-- off), then, about 15 minutes later, with a "receipt" from Apple / Google.
-- Every 5 minutes, private.check_push_results():
--   1. reads the tickets of the pushes sent (pg_net keeps the answers),
--   2. asks Expo for the receipts of tickets older than 15 minutes,
--   3. reads those receipts,
-- and deletes the tokens Expo says are no longer registered, so nothing is
-- sent to them again (the app registers a new token when it is opened).
-- Docs: https://docs.expo.dev/push-notifications/sending-notifications/
-- =============================================================================

create table private.push_batches (
  request_id bigint primary key,
  tokens     text[] not null,
  sent_at    timestamptz not null default now()
);
create table private.push_receipts (
  receipt_id    text primary key,
  token         text not null,
  sent_at       timestamptz not null default now(),
  check_request bigint
);
create index push_receipts_to_check on private.push_receipts (sent_at) where check_request is null;
create index push_receipts_check on private.push_receipts (check_request) where check_request is not null;
alter table private.push_batches enable row level security;
alter table private.push_receipts enable row level security;
revoke all on private.push_batches, private.push_receipts from public, anon, authenticated;

-- Pushes: same as milestone 6, and the tokens of each request are remembered.
create or replace function private.send_pushes()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_messages jsonb;
  v_count    integer;
  v_request  bigint;
begin
  with pending as (
    select c.id
    from public.game_challenges c
    where not c.push_sent and c.status = 'sent'
    order by c.sent_at
    limit 100
    for update skip locked
  ), marked as (
    update public.game_challenges c set push_sent = true
    from pending p where c.id = p.id
    returning c.game_id, c.player_id as user_id, 'dare'::text as kind, false as duel
  ), confirm_pending as (
    select c.id
    from public.game_challenges c
    where c.status = 'awaiting_validation' and not c.confirm_push_sent
      and coalesce(c.target_id, c.sent_by) is not null
    order by c.answered_at
    limit 100
    for update skip locked
  ), confirm_marked as (
    update public.game_challenges c set confirm_push_sent = true
    from confirm_pending p where c.id = p.id
    returning c.game_id, coalesce(c.target_id, c.sent_by) as user_id, 'confirm'::text as kind,
              c.duel_id is not null as duel
  ), messages as (
    select * from marked
    union all
    select * from confirm_marked
  )
  select jsonb_agg(jsonb_build_object(
           'to', t.token,
           'title', case
             when m.kind = 'dare' then
               case when pp.locale = 'fr' then 'Tu as été Buzzé ! ⚡' else 'You''ve been Buzzed! ⚡' end
             when m.duel then
               case when pp.locale = 'fr' then 'Duel : ton adversaire a donné son résultat' else 'Duel: your opponent gave their result' end
             when g.mode = 'sneaky' then
               case when pp.locale = 'fr' then 'Tu étais la cible d''une mission secrète ! 🕵️' else 'You were the target of a secret mission! 🕵️' end
             else
               case when pp.locale = 'fr' then 'Un défi attend ta confirmation' else 'A dare needs your confirmation' end
           end,
           'body', case
             when m.kind = 'dare' then
               case when pp.locale = 'fr' then 'Ouvre Buzzdare pour découvrir ton défi.' else 'Open Buzzdare to see your dare.' end
             when m.duel then
               case when pp.locale = 'fr' then 'Ouvre Buzzdare pour donner le tien.' else 'Open Buzzdare to give yours.' end
             else
               case when pp.locale = 'fr' then 'Ouvre Buzzdare pour confirmer.' else 'Open Buzzdare to confirm it.' end
           end,
           'sound', 'default',
           'priority', 'high',
           'channelId', 'dares',
           'data', jsonb_build_object('type', m.kind, 'game_id', m.game_id)
         )), count(*)
  into v_messages, v_count
  from messages m
  join public.games g on g.id = m.game_id
  join private.push_tokens t on t.user_id = m.user_id
  join public.profile_private pp on pp.user_id = m.user_id;

  if v_messages is not null and exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'net' and p.proname = 'http_post'
  ) then
    begin
      v_request := net.http_post(
        url := 'https://exp.host/--/api/v2/push/send',
        body := v_messages,
        headers := jsonb_build_object('Content-Type', 'application/json', 'Accept', 'application/json')
      );
      -- Remember which token each ticket of the answer is about (same order).
      insert into private.push_batches (request_id, tokens)
      select v_request, array_agg(m ->> 'to' order by n)
      from jsonb_array_elements(v_messages) with ordinality as x(m, n);
    exception when others then
      raise warning 'Push sending failed: %', sqlerrm;
    end;
  end if;
  return coalesce(v_count, 0);
end;
$$;

create function private.check_push_results()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_batch   record;
  v_body    jsonb;
  v_ticket  record;
  v_check   record;
  v_ids     text[];
  v_request bigint;
  v_removed integer := 0;
  v_n       integer;
begin
  if to_regclass('net._http_response') is null then
    return 0;
  end if;

  -- 1. Tickets of the pushes sent.
  for v_batch in
    select b.request_id, b.tokens, r.status_code, r.content
    from private.push_batches b
    join net._http_response r on r.id = b.request_id
  loop
    if v_batch.status_code = 200 then
      begin
        v_body := v_batch.content::jsonb;
      exception when others then
        v_body := null;
      end;
      for v_ticket in
        select t.value, t.n from jsonb_array_elements(coalesce(v_body -> 'data', '[]'::jsonb)) with ordinality as t(value, n)
      loop
        continue when v_ticket.n > coalesce(array_length(v_batch.tokens, 1), 0);
        if v_ticket.value ->> 'status' = 'ok' and v_ticket.value ? 'id' then
          insert into private.push_receipts (receipt_id, token)
          values (v_ticket.value ->> 'id', v_batch.tokens[v_ticket.n])
          on conflict do nothing;
        elsif v_ticket.value -> 'details' ->> 'error' = 'DeviceNotRegistered' then
          delete from private.push_tokens where token = v_batch.tokens[v_ticket.n];
          get diagnostics v_n = row_count;
          v_removed := v_removed + v_n;
        end if;
      end loop;
    end if;
    delete from private.push_batches where request_id = v_batch.request_id;
  end loop;

  -- 3. Receipts asked for earlier (step 2 of an earlier run).
  for v_check in
    select distinct p.check_request, r.status_code, r.content
    from private.push_receipts p
    join net._http_response r on r.id = p.check_request
  loop
    if v_check.status_code = 200 then
      begin
        v_body := v_check.content::jsonb -> 'data';
      exception when others then
        v_body := null;
      end;
      if jsonb_typeof(v_body) = 'object' then
        with gone as (
          select p.token from private.push_receipts p
          where p.check_request = v_check.check_request
            and v_body -> p.receipt_id -> 'details' ->> 'error' = 'DeviceNotRegistered'
        )
        delete from private.push_tokens t using gone where t.token = gone.token;
        get diagnostics v_n = row_count;
        v_removed := v_removed + v_n;
      end if;
    end if;
    delete from private.push_receipts where check_request = v_check.check_request;
  end loop;

  -- 2. Ask for the receipts of tickets older than 15 minutes (1000 at most per request).
  select array_agg(receipt_id) into v_ids
  from (select receipt_id from private.push_receipts
        where check_request is null and sent_at < now() - interval '15 minutes'
        order by sent_at limit 1000) x;
  if v_ids is not null then
    begin
      v_request := net.http_post(
        url := 'https://exp.host/--/api/v2/push/getReceipts',
        body := jsonb_build_object('ids', to_jsonb(v_ids)),
        headers := jsonb_build_object('Content-Type', 'application/json', 'Accept', 'application/json')
      );
      update private.push_receipts set check_request = v_request where receipt_id = any (v_ids);
    exception when others then
      raise warning 'Push receipts request failed: %', sqlerrm;
    end;
  end if;

  -- Expo keeps receipts 24 hours: forget anything older.
  delete from private.push_batches where sent_at < now() - interval '1 day';
  delete from private.push_receipts where sent_at < now() - interval '1 day';
  return v_removed;
end;
$$;

revoke all on function private.check_push_results() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin
      perform cron.schedule('buzzdare-push-results', '*/5 * * * *', 'select private.check_push_results()');
    exception when others then
      raise warning 'Could not schedule the push check (%). Run: select cron.schedule(''buzzdare-push-results'', ''*/5 * * * *'', ''select private.check_push_results()'');', sqlerrm;
    end;
  else
    raise notice 'pg_cron is not enabled here: the push check is not scheduled.';
  end if;
end $$;

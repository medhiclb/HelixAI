begin;
-- 08/12/2026 : la sauvegarde lit les tables par pages (lib/backup.mjs) ; seules les identités
-- Auth demandent encore une fonction, le schéma auth n’étant pas exposé par l’API.
create or replace function public.crm_backup_identities() returns jsonb language sql security definer set search_path=public as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'email',email,'email_confirmed_at',email_confirmed_at) order by id),'[]'::jsonb) from auth.users where id in(select user_id from public.crm_members)
$$;
revoke all on function public.crm_backup_identities() from public,anon,authenticated;
grant execute on function public.crm_backup_identities() to service_role;

-- 08/12/2026 : rétention, appelée par la tâche quotidienne. L’historique (crm_activity) n’avait
-- aucune limite : il est conservé 180 jours. Les opérations d’envoi terminées 30 jours (90 pour
-- celles restées incertaines, que l’écran demande de vérifier), les états OAuth expirés sont
-- effacés, et les créneaux d’agenda finis depuis plus de 30 jours aussi (même fenêtre que la
-- synchronisation, y compris pour un compte qui ne se synchronise plus).
create or replace function public.crm_maintenance(activity_days int default 180) returns jsonb language plpgsql security definer set search_path=public as $$
declare activity int;outbox int;states int;slots int;
begin
 if activity_days<30 then raise exception 'Rétention trop courte';end if;
 delete from crm_activity where created_at<now()-make_interval(days=>activity_days);get diagnostics activity=row_count;
 delete from crm_outbox where (status in('accepted','failed') and created_at<now()-interval '30 days') or created_at<now()-interval '90 days';get diagnostics outbox=row_count;
 delete from crm_oauth_states where expires_at<now();get diagnostics states=row_count;
 delete from crm_busy_slots where ends_at<now()-interval '30 days';get diagnostics slots=row_count;
 return jsonb_build_object('activity',activity,'outbox',outbox,'oauth_states',states,'busy_slots',slots,'activity_days',activity_days);
end $$;
revoke all on function public.crm_maintenance(int) from public,anon,authenticated;
grant execute on function public.crm_maintenance(int) to service_role;
-- 08/12/2026 : last_sync_at n’avance pas en cas d’échec ; la tâche quotidienne trie aussi par
-- dernière tentative pour ne pas reprendre toujours les mêmes agendas en panne.
alter table crm_calendar_accounts add column if not exists last_attempt_at timestamptz;
create index if not exists crm_outbox_created on crm_outbox(created_at);
create index if not exists crm_busy_slots_end on crm_busy_slots(ends_at);
commit;

begin;
-- 08/12/2026 : index des lectures fréquentes (boîte commune toutes les 30 s, planning,
-- historique d’une fiche, documents, recherches « data @> … » de la synchronisation).
create index if not exists crm_messages_recent on crm_messages(workspace_id,sent_at desc,id);
create index if not exists crm_external_slots_window on crm_external_slots(workspace_id,starts_at);
create index if not exists crm_activity_record on crm_activity(record_id,created_at desc);
create index if not exists crm_files_recent on crm_files(workspace_id,created_at desc);
create index if not exists crm_records_data on crm_records using gin(data jsonb_path_ops);
-- Échéances des relances et rendez-vous, sous forme de texte ISO : l’expression est immuable,
-- donc indexable, et l’ordre du texte suit celui des dates à quelques heures près (fuseau).
create index if not exists crm_records_due on crm_records(workspace_id,(coalesce(data->>'due_at',data->>'starts_at'))) where entity in('tasks','meetings');

-- 08/12/2026 : appelée chaque minute par chaque onglet ouvert. Elle parcourait toutes les
-- relances et tous les rendez-vous de l’espace ; elle ne lit plus que les échéances à ±2 jours
-- (marge pour les fuseaux), puis applique le contrôle exact à ±1 jour comme avant.
create or replace function crm_refresh_reminders(w uuid) returns void language plpgsql security definer set search_path=public as $$
declare r record;d timestamptz;
begin
 if not crm_is_member(w) then raise exception 'Accès refusé';end if;
 delete from crm_notifications n where n.workspace_id=w and n.user_id=auth.uid() and n.record_id is not null and (not exists(select 1 from crm_records x where x.id=n.record_id) or exists(select 1 from crm_records x where x.id=n.record_id and (x.data->>'done'='true' or x.data->>'status' in('Annulé','Réalisé','Terminé','Terminée'))));
 for r in select id,data,entity from crm_records where workspace_id=w and entity in('tasks','meetings')
   and coalesce(data->>'due_at',data->>'starts_at')>=to_char((now()-interval '2 days') at time zone 'UTC','YYYY-MM-DD')
   and coalesce(data->>'due_at',data->>'starts_at')<to_char((now()+interval '3 days') at time zone 'UTC','YYYY-MM-DD') loop
 begin d:=coalesce(r.data->>'due_at',r.data->>'starts_at')::timestamptz;exception when others then continue;end;
 if coalesce(r.data->>'done','false')<>'true' and d between now()-interval '1 day' and now()+interval '1 day' and coalesce(r.data->>'status','') not in('Terminé','Terminée','Fait','Annulé','Réalisé') then
 insert into crm_notifications(workspace_id,user_id,title,body,record_id,dedupe_key) select w,user_id,case when r.entity='tasks' then 'Relance à prévoir' else 'Rendez-vous à venir' end,coalesce(r.data->>'name','Échéance'),r.id,r.id::text||':'||d::text from crm_members where workspace_id=w and (user_id::text=r.data->>'owner' or coalesce(r.data->>'owner','')='') on conflict do nothing;
 end if;
 end loop;
end $$;
commit;

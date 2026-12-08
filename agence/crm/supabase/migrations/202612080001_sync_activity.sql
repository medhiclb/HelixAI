begin;
-- 08/12/2026 : la synchronisation d’agenda écrit la clé « generation » (et « calendar_linked »),
-- pas « sync_generation ». Le journal comptait donc une modification par rendez-vous et par cycle.
-- Ces clés techniques ne sont plus des changements visibles dans l’historique.
create or replace function crm_record_activity() returns trigger language plpgsql security definer set search_path=public as $$
declare r crm_records; delta jsonb; who uuid;
begin
 if TG_OP='DELETE' then r:=old;else r:=new;end if;
 who:=auth.uid();
 if TG_OP='UPDATE' then select coalesce(jsonb_object_agg(k,jsonb_build_object('before',old.data->k,'after',new.data->k)),'{}') into delta from (select jsonb_object_keys(old.data || new.data) k) x where old.data->k is distinct from new.data->k and k not in ('sync_generation','generation','calendar_linked','remote_etag','_base','_revision');if delta='{}' then return new;end if;else delta:='{}';end if;
 insert into crm_activity(workspace_id,actor_id,action,record_id,entity,title,details) values(r.workspace_id,who,lower(TG_OP),r.id,r.entity,coalesce(r.data->>'name',r.data->>'subject','Fiche'),delta);
 if TG_OP='DELETE' then return old;else return new;end if;
end $$;
commit;

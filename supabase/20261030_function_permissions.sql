-- Restrict authenticated RPCs even when Supabase default privileges explicitly grant anon.
-- Re-running is safe. Does not alter records, role checks, or authenticated grants.
begin;
revoke execute on function
 public.tf_save_financing(jsonb,uuid),
 public.tf_register_payment(jsonb),
 public.tf_save_contract_draft(uuid,jsonb),
 public.tf_review_receipt(uuid,text,text,jsonb),
 public.tf_void_payment(uuid,text),
 public.tf_access_candidate(uuid),
 public.tf_link_client(uuid,uuid,text),
 public.tf_claim_client(),
 public.tf_deposit_details(uuid),
 public.tf_owner_admin()
from public, anon;
commit;

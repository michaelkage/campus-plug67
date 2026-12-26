CREATE OR REPLACE FUNCTION public.guard_profile_sensitive_mutation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF auth.role()='service_role' THEN RETURN NEW; END IF;
  IF COALESCE(current_setting('app.trust_score_write',true),'off')='on'
     AND (NEW.plug_score IS DISTINCT FROM OLD.plug_score OR NEW.badges IS DISTINCT FROM OLD.badges)
     AND (to_jsonb(NEW)-ARRAY['plug_score','badges','updated_at'])
         IS NOT DISTINCT FROM (to_jsonb(OLD)-ARRAY['plug_score','badges','updated_at'])
  THEN RETURN NEW; END IF;
  IF COALESCE(current_setting('app.financial_write',true),'0')='1'
     AND NEW.email IS NOT DISTINCT FROM OLD.email
     AND NEW.plug_score IS NOT DISTINCT FROM OLD.plug_score
     AND NEW.total_sales IS NOT DISTINCT FROM OLD.total_sales
     AND NEW.total_earnings IS NOT DISTINCT FROM OLD.total_earnings
     AND NEW.badges IS NOT DISTINCT FROM OLD.badges
     AND NEW.is_verified IS NOT DISTINCT FROM OLD.is_verified
     AND NEW.is_suspended IS NOT DISTINCT FROM OLD.is_suspended
     AND NEW.referral_code IS NOT DISTINCT FROM OLD.referral_code
     AND NEW.streak_days IS NOT DISTINCT FROM OLD.streak_days
     AND NEW.juror_streak IS NOT DISTINCT FROM OLD.juror_streak
     AND NEW.free_listing_tokens IS NOT DISTINCT FROM OLD.free_listing_tokens
  THEN RETURN NEW; END IF;
  IF auth.uid() IS NULL OR auth.uid()<>OLD.id OR NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'Profile mutation is not authorized';
  END IF;
  IF NEW.email IS DISTINCT FROM OLD.email OR NEW.plug_score IS DISTINCT FROM OLD.plug_score
     OR NEW.total_sales IS DISTINCT FROM OLD.total_sales OR NEW.total_earnings IS DISTINCT FROM OLD.total_earnings
     OR NEW.badges IS DISTINCT FROM OLD.badges OR NEW.is_verified IS DISTINCT FROM OLD.is_verified
     OR NEW.is_suspended IS DISTINCT FROM OLD.is_suspended OR NEW.balance IS DISTINCT FROM OLD.balance
     OR NEW.plug_credit_balance IS DISTINCT FROM OLD.plug_credit_balance OR NEW.referral_code IS DISTINCT FROM OLD.referral_code
     OR NEW.streak_days IS DISTINCT FROM OLD.streak_days OR NEW.juror_streak IS DISTINCT FROM OLD.juror_streak
     OR NEW.free_listing_tokens IS DISTINCT FROM OLD.free_listing_tokens
  THEN RAISE EXCEPTION 'Protected profile fields are server-managed'; END IF;
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION public.get_department_leaderboard(p_university text)
RETURNS TABLE(rank bigint,department text,students bigint,avg_plug_score numeric,total_plug_score bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT row_number() OVER(ORDER BY avg(COALESCE(p.plug_score,0)) DESC,count(*) DESC),
         p.department,count(*),round(avg(COALESCE(p.plug_score,0)),1),
         sum(COALESCE(p.plug_score,0))::bigint
  FROM public.profiles p
  WHERE lower(btrim(p.university))=lower(btrim(p_university))
    AND NULLIF(btrim(p.department),'') IS NOT NULL
  GROUP BY p.department
  ORDER BY avg(COALESCE(p.plug_score,0)) DESC,count(*) DESC
  LIMIT 10
$$;
REVOKE ALL ON FUNCTION public.get_department_leaderboard(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_department_leaderboard(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.update_streak(p_user_id uuid)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public,extensions,pg_temp
AS $$
DECLARE
  s public.streaks%ROWTYPE;
  today date := current_date;
  new_streak integer;
BEGIN
  SELECT * INTO s FROM public.streaks WHERE user_id=p_user_id FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.streaks(user_id,current_streak,longest_streak,last_active_date,total_active_days)
    VALUES(p_user_id,1,1,today,1)
    RETURNING * INTO s;
    UPDATE public.profiles SET streak_days=1 WHERE id=p_user_id;
    RETURN json_build_object('streak',1,'longest',1,'milestone',false,'bonus',false);
  END IF;

  IF s.last_active_date=today THEN
    RETURN json_build_object('streak',s.current_streak,'longest',s.longest_streak,'milestone',false,'bonus',false);
  END IF;

  IF s.last_active_date=today-1 THEN
    new_streak:=s.current_streak+1;
    UPDATE public.streaks SET streak_frozen=false WHERE user_id=p_user_id;
  ELSIF s.last_active_date=today-2 AND s.freeze_tokens>0 AND NOT s.streak_frozen THEN
    new_streak:=s.current_streak+1;
    UPDATE public.streaks SET freeze_tokens=freeze_tokens-1,streak_frozen=true WHERE user_id=p_user_id;
  ELSE
    new_streak:=1;
    UPDATE public.streaks SET streak_frozen=false WHERE user_id=p_user_id;
  END IF;

  UPDATE public.streaks
  SET current_streak=new_streak,longest_streak=greatest(longest_streak,new_streak),
      last_active_date=today,total_active_days=total_active_days+1,updated_at=now()
  WHERE user_id=p_user_id;

  IF new_streak IN (7,14,30,60,100) THEN
    PERFORM set_config('app.trust_score_write','on',true);
    UPDATE public.profiles
    SET plug_score=least(COALESCE(plug_score,500)+(new_streak/2),1000),streak_days=new_streak
    WHERE id=p_user_id;
    INSERT INTO public.notifications(user_id,type,title,body)
    VALUES(p_user_id,'streak_milestone','🔥 '||new_streak||'-Day Streak!',
      'You earned '||(new_streak/2)||' bonus PlugScore points for consistency!');
  ELSE
    UPDATE public.profiles SET streak_days=new_streak WHERE id=p_user_id;
  END IF;

  RETURN json_build_object('streak',new_streak,'longest',greatest(s.longest_streak,new_streak),
    'milestone',new_streak IN (7,14,30,60,100),'bonus',new_streak IN (7,14,30,60,100));
END;
$$;
REVOKE ALL ON FUNCTION public.update_streak(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.update_streak(uuid) TO service_role;
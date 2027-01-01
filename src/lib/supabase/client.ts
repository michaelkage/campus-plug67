import { createClient } from '@supabase/supabase-js'
import type { Database, PublicProfileVerificationStats } from '@/types/database'
import { debugFetch } from '@/lib/debugger'

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  throw new Error(
    '[CampusPlug] Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY.\n' +
    'Copy .env.example → .env and fill in your Supabase project credentials.'
  )
}

export interface RpcDefinitions {
  get_price_floor:{Args:{p_category:string;p_university:string};Returns:{floor_price:number;median_price:number|null;q1_price:number|null;q3_price:number|null;iqr:number;has_floor:boolean}}
  provision_my_emergency_tokens:{Args:Record<string,never>;Returns:number}
  get_price_suggestion:{Args:{p_category:string;p_university:string};Returns:unknown}
  get_market_intelligence:{Args:{p_category:string;p_university:string};Returns:unknown}
  transfer_plug_credit:{Args:{p_recipient_id:string;p_amount:number;p_reason?:string|null};Returns:{success?:boolean;[key:string]:unknown}}
  create_wallet_micro_escrow:{Args:{p_listing_id:string};Returns:{success?:boolean;[key:string]:unknown}}
  resolve_wallet_micro_escrow:{Args:{p_transaction_id:string;p_action:string;p_qr_secret?:string|null};Returns:{success?:boolean;status?:string;transaction_id?:string;[key:string]:unknown}}
  create_pending_paystack_transaction:{Args:{p_listing_id:string;p_paystack_ref:string};Returns:{success?:boolean;code?:string;message?:string;transaction_id?:string;id?:string;listing_id?:string;buyer_id?:string;seller_id?:string;amount?:number;status?:string;paystack_ref?:string;[key:string]:unknown}}
  increment_spoof_flag:{Args:{p_user_id:string};Returns:unknown}
  get_department_leaderboard:{Args:{p_university:string};Returns:unknown}
  create_session_handoff:{Args:{p_transaction_id:string};Returns:unknown}
  write_security_audit:{Args:{p_entity_type:string;p_entity_id:string;p_action:string;p_metadata?:Record<string,unknown>|null};Returns:string}
  get_public_profile_stats:{Args:{p_profile_id:string};Returns:PublicProfileVerificationStats}
  get_campus_opportunity_links:{Args:{p_opportunity_id:string};Returns:{application_url:string;source_url:string|null}[]}
  get_eligible_campus_opportunity_links:{Args:{p_opportunity_id:string};Returns:{application_url:string;source_url:string|null}[]}
}
type RpcName=keyof RpcDefinitions
type RpcResult<Name extends RpcName>={data:RpcDefinitions[Name]['Returns']|null;error:{message:string}|null}
const AUTH_STORAGE_KEY = 'cp_auth'
const AUTH_PERSISTENCE_KEY = 'cp_auth_remember'

function preferredAuthStorage(): Storage | null {
  if (typeof window === 'undefined') return null
  return window.localStorage.getItem(AUTH_PERSISTENCE_KEY) === 'false'
    ? window.sessionStorage
    : window.localStorage
}

/**
 * Supabase normally persists every session in localStorage. This adapter
 * keeps the same storage key while allowing the sign-in screen to choose
 * persistent local storage or tab-scoped session storage.
 */
const authStorage = {
  getItem(key: string) {
    const storage = preferredAuthStorage()
    return storage?.getItem(key) ?? null
  },
  setItem(key: string, value: string) {
    const storage = preferredAuthStorage()
    if (!storage) return
    const other = storage === window.localStorage ? window.sessionStorage : window.localStorage
    other.removeItem(key)
    storage.setItem(key, value)
  },
  removeItem(key: string) {
    if (typeof window === 'undefined') return
    window.localStorage.removeItem(key)
    window.sessionStorage.removeItem(key)
  },
}

/** Choose whether this device keeps the Supabase refresh session after closing the tab. */
export function setAuthPersistence(rememberMe: boolean) {
  if (typeof window === 'undefined') return
  const current = window.localStorage.getItem(AUTH_STORAGE_KEY)
    ?? window.sessionStorage.getItem(AUTH_STORAGE_KEY)
  window.localStorage.setItem(AUTH_PERSISTENCE_KEY, rememberMe ? 'true' : 'false')
  if (current) {
    const destination = rememberMe ? window.localStorage : window.sessionStorage
    const other = rememberMe ? window.sessionStorage : window.localStorage
    destination.setItem(AUTH_STORAGE_KEY, current)
    other.removeItem(AUTH_STORAGE_KEY)
  }
}

const rawSupabase=createClient<Database>(SUPABASE_URL,SUPABASE_ANON_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storageKey:AUTH_STORAGE_KEY,storage:authStorage,flowType:'pkce',experimental:{passkey:true}},realtime:{params:{eventsPerSecond:12}},global:{headers:{'x-app-version':'3.1.0'},fetch:debugFetch}})
type TypedRpcClient=Omit<typeof rawSupabase,'rpc'>&{rpc<Name extends RpcName>(name:Name,args:RpcDefinitions[Name]['Args']):Promise<RpcResult<Name>>;rpc(name:string,args?:Record<string,unknown>):Promise<{data:unknown;error:{message:string}|null}>}
export const supabase:TypedRpcClient=rawSupabase as unknown as TypedRpcClient
export { SUPABASE_URL, SUPABASE_ANON_KEY }

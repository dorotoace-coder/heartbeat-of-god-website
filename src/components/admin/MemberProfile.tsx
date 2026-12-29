"use client";

import WhatsAppPreferences from "./WhatsAppPreferences";
import PulseHint from "./PulseHint";
import MinistryLogo from "@/components/ui/MinistryLogo";
import { useEffect, useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase";

type Profile = { full_name:string; email:string; phone:string|null; address:string|null; member_type:string; department_id:string|null; ministry_emails:boolean; partnership_invitations:boolean; reviewed_at:string|null };
export default function MemberProfile() {
  const [account,setAccount]=useState<{id:string}|null>(null);
  const [pilotAccess,setPilotAccess]=useState(false);
  const [profile,setProfile]=useState<Profile|null>(null);
  const [departments,setDepartments]=useState<{id:string;name:string}[]>([]);
  const [status,setStatus]=useState("Loading your profile…");
  const [saving,setSaving]=useState(false);
  useEffect(()=>{
    let active=true;
    async function load(){
      const auth=await supabase.auth.getUser();if(!active)return;
      if(!auth.data.user){setStatus("Please sign in to open your profile.");return;}
      const user=auth.data.user;
      const [record,teams,pilot]=await Promise.all([
        supabase.from("member_profile_intake").select("full_name,email,phone,address,member_type,department_id,ministry_emails,partnership_invitations,reviewed_at").eq("user_id",user.id).maybeSingle(),
        supabase.from("departments").select("id,name").not("name","is",null).order("display_order"),
        process.env.NEXT_PUBLIC_WA_PRODUCTION_PILOT === "true"
          ? supabase.rpc("wa_production_pilot").maybeSingle()
          : Promise.resolve({data:null,error:null}),
      ]);
      if(!active)return;
      if(record.error||teams.error){setStatus("Your profile could not load. Refresh to try again.");return;}
      setAccount(user);
      setPilotAccess(!pilot.error && pilot.data !== null);
      setDepartments(teams.data??[]);
      setProfile(record.data??{full_name:user.user_metadata?.full_name??"",email:user.email??"",phone:"",address:"",member_type:"exploring",department_id:"",ministry_emails:false,partnership_invitations:false,reviewed_at:null});
      setStatus(record.data?.reviewed_at?"Your details have been reviewed.":record.data?"Your details are awaiting staff review.":"Complete your details below. You can update them later.");
    }
    void load().catch(()=>{if(active)setStatus("Your profile could not load. Refresh to try again.");});
    return()=>{active=false;};
  },[]);
  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(saving)return;
    const form=new FormData(event.currentTarget);setSaving(true);
    try{
      const result=await supabase.rpc("save_my_member_profile",{p_name:String(form.get("name")??"").trim(),p_phone:String(form.get("phone")??"").trim(),p_address:String(form.get("address")??"").trim(),p_type:form.get("type"),p_department:form.get("department")||null,p_ministry:form.has("ministry"),p_partnership:form.has("partnership")});
      if(result.error)throw result.error;
      setStatus("Profile saved. Staff will review it and update the directory. This does not give staff access.");
    }catch{setStatus("We could not confirm the save. Please try again. Saving again updates the same profile.");}
    finally{setSaving(false);}
  }
  const input="mt-2 min-h-12 w-full rounded-xl border border-pulse-100 bg-pulse-50/50 p-3 text-slate-950 focus:outline-2 focus:outline-pulse-600";
  return <main id="main-content" className="min-h-screen bg-pulse-50 px-4 py-8 text-slate-950"><div className="mx-auto max-w-2xl space-y-6">
    <header><MinistryLogo className="mb-5" /><p className="text-xs font-bold uppercase tracking-widest text-pulse-700">Heartbeat of God · HBG Pulse OS</p><div className="flex min-w-0 items-center gap-1">
  <h1 className="mt-3 text-3xl font-semibold text-pulse-950">My member profile</h1>
  <PulseHint label="My member profile">Check your name and contact details before submitting them for review.</PulseHint>
</div><p className="mt-3 text-sm leading-6 text-slate-600">Keep your contact details up to date. The ministry team reviews changes before updating the directory. Your serving interest helps the team guide you. Department access needs an authorised assignment. You can see only your own profile here.</p></header>
    <p role="status" className="rounded-2xl border border-pulse-100 bg-white p-4 text-sm">{status}</p>
    {profile&&<form onSubmit={save} className="space-y-5 rounded-3xl border border-white bg-white p-6 shadow-[0_10px_0_-5px_#e0d7ec,0_25px_55px_-30px_rgba(46,26,92,0.3)]">
      <label className="block text-sm font-medium">Full name<input data-h-step="Use the name your team will recognise when assigning duties." name="name" defaultValue={profile.full_name} maxLength={160} autoComplete="name" className={input} required /></label>
      <div className="text-sm"><p className="font-medium">Account email</p><p className="mt-2 break-all text-slate-600">{profile.email}</p></div>
      <label className="block text-sm font-medium">Phone number (optional)<input type="tel" name="phone" defaultValue={profile.phone??""} maxLength={50} autoComplete="tel" className={input} /></label>
      <label className="block text-sm font-medium">Address (optional)<textarea name="address" defaultValue={profile.address??""} maxLength={500} autoComplete="street-address" className={input} rows={3} /></label>
      <label className="block text-sm font-medium">How do you connect with the ministry?<select name="type" defaultValue={profile.member_type} className={input}><option value="exploring">I am exploring</option><option value="visitor">I am new here</option><option value="member">I consider myself a member</option></select></label>
      <label className="block text-sm font-medium">Where would you like to serve? (optional)<select data-h-step="Choose where you would like to serve. This records interest only." name="department" defaultValue={profile.department_id??""} className={input}><option value="">Not sure yet</option>{departments.map(d=><option value={d.id} key={d.id}>{d.name}</option>)}</select></label>
      <p className="text-xs leading-5 text-slate-500">This records your interest only. It does not give staff access.</p>
      <fieldset className="space-y-3 border-t border-pulse-100 pt-5"><legend className="text-sm font-semibold">Optional email preferences</legend>
        <label className="flex gap-3 text-sm leading-6"><input name="ministry" type="checkbox" defaultChecked={profile.ministry_emails} className="mt-1 h-4 w-4 shrink-0" />Send me ministry news and announcements.</label>
        <label className="flex gap-3 text-sm leading-6"><input name="partnership" type="checkbox" defaultChecked={profile.partnership_invitations} className="mt-1 h-4 w-4 shrink-0" />Send me invitations to learn about ministry partnership.</label>
        <p className="text-xs leading-5 text-slate-500">Both are optional. Change them here anytime. Partnership reminders are set in My partnerships.</p>
      </fieldset>
      <button disabled={saving} className="min-h-12 rounded-xl bg-pulse-950 px-6 font-semibold text-white disabled:opacity-60">{saving?"Saving…":"Save my profile"}</button>
    </form>}
    {profile && account && (process.env.NEXT_PUBLIC_WA_PREFERENCES === "true" || (process.env.NEXT_PUBLIC_WA_PRODUCTION_PILOT === "true" && pilotAccess)) && <WhatsAppPreferences key={account.id} account={account} productionPilot={pilotAccess} />}
  </div></main>;
}

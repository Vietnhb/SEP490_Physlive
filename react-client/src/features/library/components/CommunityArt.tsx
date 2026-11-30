type Props = { topic?: string; title?: string; hero?: boolean };
/** Illustrative topic diagrams, not a preview of the simulation's computed result. */
export function CommunityArt({topic="",title="",hero=false}:Readonly<Props>) {
 const key=(topic+" "+title).normalize("NFD").replaceAll(/[\u0300-\u036f]/g,"").toLowerCase();
 let kind: "spring" | "pendulum" | "circuit" | "projectile";
 if (/spring|lo xo/.test(key)) kind = "spring";
 else if (/pendulum|con lac|oscillat|dao dong/.test(key)) kind = "pendulum";
 else if (/circuit|current|electric|ohm|dien/.test(key)) kind = "circuit";
 else kind = "projectile";
 const renderHero = () => {
   if (hero) return <><ellipse cx="120" cy="89" rx="88" ry="34" fill="var(--teal-3)" stroke="none" /><rect x="33" y="55" width="45" height="57" rx="5" fill="var(--color-panel-solid)" /><rect x="85" y="27" width="49" height="66" rx="5" fill="var(--color-panel-solid)" /><rect x="143" y="55" width="48" height="57" rx="5" fill="var(--color-panel-solid)" /><path d="M41 94q14-39 29-6M92 70q10-36 17-12t18-14M153 72h28v26h-28Z" stroke="#23919a" /><path d="m181 23 2 6 6 0-5 4 2 6-5-4-5 4 2-6-5-4h6Z" fill="#23919a" stroke="none" /></>;
   if (kind==="pendulum") return <><path d="M65 19h112M69 11l8 8m7-8 8 8m7-8 8 8m7-8 8 8m7-8 8 8m7-8 8 8m7-8 8 8M119 19v99" /><path d="M119 19l32 91" /><path d="M84 105q35 25 67 5" strokeDasharray="2 4" /><path d="M119 19v99" strokeDasharray="3 4" stroke="#91a7bb" /><circle cx="151" cy="110" r="14" fill="#23919a" /><circle cx="147" cy="105" r="3" fill="#b9e4e8" stroke="none" /><path d="M151 124v13m-3-4 3 4 3-4" /><text x="161" y="135" fontSize="8" fill="#34577b" stroke="none">mg</text></>;
   if (kind==="spring") return <><path d="M76 18h89m-87-7 7 7m7-7 7 7m7-7 7 7m7-7 7 7m7-7 7 7m7-7 7 7m7-7 7 7M120 18v9l-13 8 26 9-26 9 26 9-26 9 13 8v10" /><rect x="97" y="89" width="47" height="32" rx="3" fill="#23919a" /><path d="M60 84v41m-4-35 4-6 4 6M180 80v50m-4-44 4-6 4 6m-8 38 4 6 4-6M70 105h25" strokeDasharray="2 3" /><text x="117" y="110" fontSize="9" fill="#d1f0f1" stroke="none">m</text></>;
   if (kind==="circuit") return <><path d="M49 75V40h48l5-7 7 14 7-14 7 14 7-14 7 14 5-7h44v35m0 0v41h-54m-83-33v33h63l20-12M41 75h16m-12 8h8" /><circle cx="186" cy="78" r="14" fill="#23919a" /><path d="m180 72 12 12m0-12-12 12m20-24 5-5m-2 23h8m-10 17 5 5" /><circle cx="112" cy="116" r="2" fill="#34577b" /><text x="116" y="24" fontSize="8" fill="#34577b" stroke="none">R</text><text x="25" y="82" fontSize="8" fill="#34577b" stroke="none">E</text></>;
   return <><path d="M28 126h183M42 126V39h27v87M42 58h27M42 77h27M42 96h27M42 115h27M55 39v19m0 19v19m0 19v11M88 43q62-2 104 79" strokeDasharray="0" /><path d="M88 43q62-2 104 79" stroke="#edf0f5" strokeWidth="3" /><path d="M88 43q62-2 104 79" strokeDasharray="3 7" /><circle cx="122" cy="54" r="9" fill="#23919a" /><path d="M132 54h30m-5-3 5 3-5 3M122 63v23m-3-5 3 5 3-5M34 126l-5 7m21-7-5 7m21-7-5 7m21-7-5 7m21-7-5 7m21-7-5 7m21-7-5 7m21-7-5 7m21-7-5 7m21-7-5 7" /><text x="164" y="51" fontSize="8" fill="#34577b" stroke="none">v₀</text><text x="128" y="84" fontSize="8" fill="#34577b" stroke="none">g</text></>;
 };
 return <svg viewBox="0 0 240 145" width={hero?155:200} height={hero?90:128} aria-hidden="true" fill="none" stroke="#34577b" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
 {renderHero()}
 </svg>;
}

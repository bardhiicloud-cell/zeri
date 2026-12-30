import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Award,
  BadgeCheck,
  CheckCircle2,
  Flame,
  HeartHandshake,
  Landmark,
  Megaphone,
  ShieldCheck,
  Siren,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { usePageMeta } from '../lib/usePageMeta';
import { useHeritageLang } from '../lib/heritage/useLang';
import { useStore } from '../lib/store';
import { BrandMark } from '../components/BrandLogo';
import { AuraPage } from '../components/aura/Aura';
import AdBanner from '../components/AdBanner.tsx';

interface Pillar {
  id: string;
  icon: LucideIcon;
  to: string;
  kicker: { sq: string; en: string };
  title: { sq: string; en: string };
  lead: { sq: string; en: string };
  points: { sq: string; en: string }[];
  cta: { sq: string; en: string };
}

const PILLARS: Pillar[] = [
  {
    id: 'raporto',
    icon: Siren,
    to: '/raporto',
    kicker: { sq: 'Veprim i Menjëhershëm', en: 'Immediate Action' },
    title: { sq: 'Raporto & Detyro Zgjidhjen', en: 'Report & Drive Solutions' },
    lead: {
      sq: 'Një rrugë e prishur, mbeturina, mungesë uji apo abuzim me detyrën — brenda 15 sekondave bëhet rast publik me afat zyrtar.',
      en: 'A broken road, waste, water outage, or abuse of office — in 15 seconds it becomes a public case with an official deadline.',
    },
    points: [
      { sq: 'Foto/video me fshirje automatike të EXIF/GPS për sigurinë tënde.', en: 'Photo/video with automatic EXIF/GPS stripping for your safety.' },
      { sq: 'Merr Track ID unik dhe ndiq çdo hap deri në zgjidhje.', en: 'Get a unique Track ID and track every step until resolved.' },
      { sq: 'Kur fqinjët e mbështesin, presioni publik e detyron komunën të veprojë.', en: 'When neighbors back it, public pressure compels action.' },
    ],
    cta: { sq: 'Raporto tani', en: 'Report now' },
  },
  {
    id: 'zeri',
    icon: Megaphone,
    to: '/sondazhet',
    kicker: { sq: 'Fuqia e Komunitetit', en: 'Community Power' },
    title: { sq: 'Voto, Propozo & Drejto Agjendën', en: 'Vote, Propose & Shape the Agenda' },
    lead: {
      sq: 'Nuk vendoset më pas dyerve të mbyllura. Sondazhet, Banka e Ideve dhe renditja e 38 komunave e bëjnë vullnetin e qytetarëve të pamundur për t’u injoruar.',
      en: 'Decisions no longer happen behind closed doors. Polls, the Idea Bank, and the 38-municipality ranking make citizens’ will impossible to ignore.',
    },
    points: [
      { sq: 'Voto me 1 klik në sondazhet që prekin lagjen dhe vendin.', en: 'Vote in 1 click on polls shaping your neighborhood and country.' },
      { sq: 'Propozo projekte konkrete në Bankën e Ideve të qytetit tënd.', en: 'Propose concrete projects in your city’s Idea Bank.' },
      { sq: 'Shih me fakte cilat komuna punojnë dhe cilat vonojnë.', en: 'See with hard data which municipalities deliver and which stall.' },
    ],
    cta: { sq: 'Hap sondazhet', en: 'Open polls' },
  },
  {
    id: 'lajme',
    icon: ShieldCheck,
    to: '/lajme',
    kicker: { sq: 'E Vërteta Publike', en: 'Public Truth' },
    title: { sq: 'Antikorrupsion & Lajme të Verifikuara', en: 'Anti-Corruption & Verified News' },
    lead: {
      sq: 'Fakte të verifikuara për paratë publike, njoftime emergjente nga terreni dhe mbrojtje ndaj propagandës — pa sensacionalizëm.',
      en: 'Verified facts on public money, live ground notices, and protection against propaganda — without sensationalism.',
    },
    points: [
      { sq: 'Njoftime zyrtare dhe sinjalizime të drejtpërdrejta nga 38 komunat.', en: 'Official notices and direct alerts from all 38 municipalities.' },
      { sq: 'Dërgo lajm ose dokument të verifikueshëm në redaksi me "Lajmëro".', en: 'Submit a verifiable tip or document to the newsroom via "Report news".' },
      { sq: 'Çdo pretendim i mbështetur në burime të hapura dhe prova.', en: 'Every claim backed by open sources and evidence.' },
    ],
    cta: { sq: 'Lexo lajmet', en: 'Read news' },
  },
];

const CITIZEN_TRUTHS = [
  {
    icon: Flame,
    title: { sq: 'Asnjë problem nuk harrohet më', en: 'No problem gets forgotten' },
    desc: {
      sq: 'Çdo raportim merr Track ID dhe mbetet i dukshëm publikisht derisa institucioni të përgjigjet dhe ta zgjidhë.',
      en: 'Every report gets a Track ID and stays publicly visible until the institution responds and resolves it.',
    },
  },
  {
    icon: Users,
    title: { sq: 'Nga 1 qytetar në presion masiv', en: 'From 1 citizen to collective power' },
    desc: {
      sq: 'Kur lagjja jote bashkohet prapa një problemi, nuk është më ankesë individuale — bëhet prioritet publik.',
      en: 'When your neighborhood rallies behind an issue, it is no longer an individual complaint — it becomes a public priority.',
    },
  },
  {
    icon: Award,
    title: { sq: 'Ndikimi yt rritet në 5 Faza', en: 'Your impact grows across 5 Phases' },
    desc: {
      sq: 'Çdo kontribut real të ngjit nga Qytetar i Ri deri te Ambasador Qytetar me Shenjën Blu ✓ — sepse puna jote vlen.',
      en: 'Every real contribution advances you from New Citizen to Civic Ambassador with the Blue Tick ✓ — because your work matters.',
    },
  },
  {
    icon: HeartHandshake,
    title: { sq: '100% e Qytetarëve, 0% Partiake', en: '100% Citizen-Owned, 0% Partisan' },
    desc: {
      sq: 'Kjo platformë nuk u shërben partive as zyrave. Është ndërtuar për njeriun e thjeshtë në Kosovë dhe Diasporë.',
      en: 'This platform serves no party or office. It is built for everyday people across Kosovo and the Diaspora.',
    },
  },
] as const;

export default function ZeriQytetarPage() {
  const { lang } = useHeritageLang();
  const sq = lang === 'sq';
  const reports = useStore((s) => s.reports);
  const resolvedCount = reports.filter((r) => r.status === 'Resolved' || r.status === 'Closed').length;

  usePageMeta(
    sq ? 'Zëri i Qytetarëve — Kjo është Platforma Jote' : 'Citizens’ Voice — This Is Your Platform',
    sq
      ? 'Platforma e pavarur e qytetarëve të Kosovës: raporto problemet, ndiko në vendime dhe ndërto komunitetin tënd.'
      : 'The independent platform of Kosovo citizens: report problems, shape decisions, and build your community.',
  );

  return (
    <AuraPage>
      <div className="mx-auto max-w-[1160px] space-y-8 pb-10">
        {/* 1. EMOTIONAL CITIZEN-OWNED HERO */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          className="relative overflow-hidden rounded-[28px] border border-blue-500/20 bg-gradient-to-br from-[#06132b] via-[#0c2756] to-[#164694] px-6 py-9 text-white shadow-[0_28px_80px_-32px_rgba(6,19,43,0.75)] sm:px-10 sm:py-12"
        >
          <div
            aria-hidden="true"
            className="hidden"
          />
          <div
            aria-hidden="true"
            className="hidden"
          />

          <div className="relative z-10 mx-auto max-w-3xl text-center">
            <BrandMark className="mx-auto h-16 w-16 sm:h-20 sm:w-20" />
            <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3.5 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-cyan-200 backdrop-blur-sm">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              <span>{sq ? 'Platforma e Qytetarëve të Kosovës · 100% e Pavarur' : 'Kosovo Citizens’ Platform · 100% Independent'}</span>
            </div>

            <h1 className="mt-4 font-serif text-3xl font-black leading-[1.08] tracking-tight sm:text-5xl">
              {sq ? (
                <>
                  Kjo është Platforma <span className="text-cyan-300">Jote</span>.<br />
                  Zëri yt ndërton Kosovën.
                </>
              ) : (
                <>
                  This is <span className="text-cyan-300">Your</span> Platform.<br />
                  Your voice builds Kosovo.
                </>
              )}
            </h1>

            <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-blue-100/90 sm:text-base">
              {sq
                ? 'Nuk i përket asnjë partie, asnjë pushteti dhe asnjë interesi privat — i përket qytetarit që nuk pranon të heshtë. Çdo foto që ngarkon, çdo problem që raporton dhe çdo votë që jep, e kthen zërin tënd në ndryshim të matshëm në lagjen tënde.'
                : 'It belongs to no party, no office, and no private interest — it belongs to every citizen who refuses to stay silent. Every photo you upload, every issue you report, and every vote you cast turns your voice into measurable change.'}
            </p>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Link
                to="/raporto"
                className="inline-flex min-h-12 items-center gap-2 rounded-2xl bg-white px-6 text-sm font-black text-slate-950 shadow-lg transition hover:bg-cyan-50 active:scale-[0.98]"
              >
                <span>{sq ? 'Fillo me një Raportim' : 'Start with a Report'}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                to="/profili"
                className="inline-flex min-h-12 items-center gap-2 rounded-2xl border border-white/25 bg-white/10 px-5 text-sm font-bold text-white backdrop-blur-sm transition hover:bg-white/20"
              >
                <BadgeCheck className="h-4 w-4 text-cyan-300" aria-hidden="true" />
                <span>{sq ? 'Profili & 5 Fazat e Tua' : 'Your Profile & 5 Phases'}</span>
              </Link>
            </div>

            {/* Live Impact Metrics */}
            <div className="mt-8 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {[
                { val: '38 / 38', lbl: sq ? 'Komuna të Lidhura' : 'Municipalities Connected' },
                { val: reports.length > 0 ? `${reports.length}+` : '24/7', lbl: sq ? 'Raste në Regjistër' : 'Cases Tracked' },
                { val: resolvedCount > 0 ? `${resolvedCount}` : '100%', lbl: sq ? (resolvedCount > 0 ? 'Të Zgjidhura' : 'Publike & Transparente') : 'Public & Transparent' },
                { val: '5 Faza', lbl: sq ? 'Rrugëtim Qytetar' : 'Civic Progression' },
              ].map((m) => (
                <div
                  key={m.lbl}
                  className="rounded-2xl border border-white/15 bg-white/10 px-3 py-3 text-center backdrop-blur-md"
                >
                  <p className="font-mono text-lg font-black text-white sm:text-xl">{m.val}</p>
                  <p className="mt-0.5 text-[11px] font-semibold text-blue-100/85">{m.lbl}</p>
                </div>
              ))}
            </div>
          </div>
        </motion.section>

        {/* 2. THREE PILLARS OF CITIZEN POWER */}
        <section className="space-y-4">
          <div className="px-1">
            <p className="text-[11px] font-black uppercase tracking-[0.16em] text-blue-600 dark:text-cyan-400">
              {sq ? 'Si e ndryshon qytetin tënd' : 'How you change your city'}
            </p>
            <h2 className="mt-0.5 font-serif text-2xl font-black tracking-tight text-slate-900 sm:text-3xl dark:text-white">
              {sq ? 'Tre mjete të fuqishme — të gjitha në dorën tënde' : 'Three powerful tools — all in your hands'}
            </h2>
          </div>

          <ul className="grid gap-4 lg:grid-cols-3">
            {PILLARS.map((p, idx) => (
              <motion.li
                key={p.id}
                initial={{ opacity: 0, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.28, delay: idx * 0.06 }}
              >
                <Link
                  to={p.to}
                  className="group flex h-full flex-col gap-4 rounded-[24px] border border-slate-200/85 bg-white p-6 shadow-2xs transition hover:-translate-y-1 hover:border-blue-300 hover:shadow-lg dark:border-white/10 dark:bg-slate-900"
                >
                  <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-sm transition group-hover:scale-105">
                    <p.icon className="h-6 w-6" aria-hidden="true" />
                  </span>
                  <div className="space-y-1">
                    <p className="text-[11px] font-black uppercase tracking-wider text-blue-600 dark:text-cyan-400">
                      {p.kicker[lang]}
                    </p>
                    <h3 className="font-serif text-xl font-black leading-snug text-slate-900 dark:text-white">
                      {p.title[lang]}
                    </h3>
                  </div>
                  <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">{p.lead[lang]}</p>
                  <ul className="flex-1 space-y-2 border-t border-slate-100 pt-4 text-xs text-slate-600 dark:border-white/10 dark:text-slate-300">
                    {p.points.map((pt) => (
                      <li key={pt.sq} className="flex items-start gap-2 leading-snug">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-cyan-400" aria-hidden="true" />
                        <span>{pt[lang]}</span>
                      </li>
                    ))}
                  </ul>
                  <span className="inline-flex items-center gap-1.5 pt-1 text-sm font-black text-blue-600 dark:text-cyan-400">
                    {p.cta[lang]}
                    <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" aria-hidden="true" />
                  </span>
                </Link>
              </motion.li>
            ))}
          </ul>
        </section>

        {/* 3. EMOTIONAL MANIFESTO: PSE KJO ËSHTË PLATFORMA JOTE */}
        <section className="space-y-4">
          <div className="px-1">
            <p className="text-[11px] font-black uppercase tracking-[0.16em] text-blue-600 dark:text-cyan-400">
              {sq ? 'Përkatësia & Ndikimi' : 'Ownership & Impact'}
            </p>
            <h2 className="mt-0.5 font-serif text-2xl font-black tracking-tight text-slate-900 sm:text-3xl dark:text-white">
              {sq ? 'Pse qytetarët e ndiejnë këtë platformë si të tyren' : 'Why citizens feel this platform is truly theirs'}
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            {CITIZEN_TRUTHS.map((item, idx) => (
              <motion.article
                key={item.title.sq}
                initial={{ opacity: 0, y: 10 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.25, delay: idx * 0.05 }}
                className="flex items-start gap-4 rounded-[22px] border border-slate-200/85 bg-white p-5 shadow-2xs dark:border-white/10 dark:bg-slate-900"
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-cyan-300">
                  <item.icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">{item.title[lang]}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm dark:text-slate-300">
                    {item.desc[lang]}
                  </p>
                </div>
              </motion.article>
            ))}
          </div>
        </section>

        {/* 4. ELEVATED EMOTIONAL CLOSING BANNER ("Një vend, një zë") */}
        <section className="relative overflow-hidden rounded-[26px] border border-slate-800 bg-gradient-to-r from-[#091833] via-[#112c5c] to-[#1a438a] p-6 text-white shadow-lg sm:p-9">
          <div className="relative z-10 flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
            <div className="flex items-start gap-4">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/10 text-cyan-300 backdrop-blur-sm">
                <Landmark className="h-6 w-6" aria-hidden="true" />
              </span>
              <div>
                <p className="text-[11px] font-black uppercase tracking-[0.16em] text-cyan-300">
                  {sq ? 'Një vend, një zë' : 'One country, one voice'}
                </p>
                <h2 className="mt-1 font-serif text-xl font-black sm:text-2xl">
                  {sq
                    ? 'Mos prit që dikush tjetër ta rregullojë — bëhu zëri i lagjes tënde sot.'
                    : 'Don’t wait for someone else to fix it — become the voice of your neighborhood today.'}
                </h2>
                <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-blue-100/85 sm:text-sm">
                  {sq
                    ? 'Sa më shumë qytetarë flasin me fakte, aq më pak hapësirë mbetet për harresën, korrupsionin dhe neglizhencën.'
                    : 'The more citizens speak with facts, the less room remains for neglect, corruption, and indifference.'}
                </p>
              </div>
            </div>

            <div className="flex w-full flex-wrap gap-2.5 md:w-auto md:shrink-0">
              <Link
                to="/raporto"
                className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-white px-5 text-sm font-black text-slate-950 shadow-md transition hover:bg-cyan-50 md:flex-none"
              >
                <span>{sq ? 'Fillo me një raport' : 'Start with a report'}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                to="/rreth-projektit"
                className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 text-sm font-bold text-white transition hover:bg-white/20 md:flex-none"
              >
                <span>{sq ? 'Rreth Projektit' : 'About the Project'}</span>
              </Link>
            </div>
          </div>
        </section>

        <AdBanner position="banner" slotIndex={2} slotLabel="Pozicioni 3 · Mbështetës Zyrtar" className="max-w-none" />
      </div>
    </AuraPage>
  );
}

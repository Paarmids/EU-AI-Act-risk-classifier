// The free classifier's six examples, so a new user can start from one.
import { fromV1, type V1Answers } from '../../../engine/src/v1-adapter.ts';
import type { Answers } from '../../../catalog/src/generated/types.ts';

const V1: { label: string; a: V1Answers }[] = [
  { label: 'CV screening tool', a: { name: 'TalentMatch candidate ranking', description: 'SaaS tool that scores and ranks job applicants for recruiters at EU employers.', role: 'provider', annexIII: ['emp-recruit'], profiling: true } },
  { label: 'Bank credit scoring', a: { name: 'Retail credit scoring model', description: 'A bank uses a vendor model to assess the creditworthiness of consumer loan applicants.', role: 'deployer', annexIII: ['svc-credit'], profiling: true } },
  { label: 'Customer service chatbot', a: { name: 'Support assistant', description: 'Chatbot on an e-commerce site that answers order and returns questions.', role: 'both', transparency: ['chatbot', 'synthetic'] } },
  { label: 'Court document sorter', a: { name: 'Registry intake sorter', description: 'Sorts incoming court filings into case categories for clerks. Does not assess the merits.', role: 'provider', annexIII: ['justice'], art63: ['narrow'] } },
  { label: 'Staff emotion monitor', a: { name: 'Call-centre mood tracker', description: 'Analyses agents\u2019 voices during calls to infer stress and frustration for team leads.', role: 'deployer', prohibited: ['emotionWork'], annexIII: ['bio-emo'] } },
  { label: 'Email spam filter', a: { name: 'Inbox spam filter', description: 'Classifies incoming email as spam.', role: 'both' } },
];

export const PRESETS: { label: string; answers: Answers }[] = V1.map(p => ({ label: p.label, answers: fromV1(p.a) }));

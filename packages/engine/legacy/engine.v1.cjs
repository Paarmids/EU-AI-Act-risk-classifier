/*
 * EU AI Act risk classifier: rules engine
 * Regulation (EU) 2024/1689, as amended by the Digital Omnibus on AI
 * (Regulation (EU) 2026/1744, in force 27 July 2026).
 *
 * FROZEN v1 reference, used only by the golden tests in packages/engine/tests.
 * Do not edit. The live engine is packages/engine/src/engine.ts.
 *
 * Pure function: classify(answers, today) -> result.
 * No network calls, no LLM. Every conclusion carries the article it rests on.
 * Law last reviewed: 21 December 2026. Not legal advice.
 */
(function (root) {
  'use strict';

  const LAW_REVIEWED = '2026-12-21';

  // Key application dates (ISO, local)
  const D = {
    entry: '2024-08-01',
    prohibitions: '2025-02-02',
    literacy: '2025-02-02',
    gpai: '2025-08-02',
    gpaiLegacy: '2027-08-02',
    transparency: '2026-08-02',
    transparencyLegacy: '2026-12-02',
    newBans: '2026-12-02',
    annexIII: '2027-12-02',
    annexI: '2028-08-02',
    publicLegacy: '2030-08-02'
  };

  const PROHIBITED = [
    { id: 'manipulation', ref: 'Art. 5(1)(a)', label: 'Uses subliminal, manipulative or deceptive techniques that materially distort behaviour and are likely to cause significant harm' },
    { id: 'vulnerability', ref: 'Art. 5(1)(b)', label: 'Exploits vulnerabilities due to age, disability or social or economic situation, causing significant harm' },
    { id: 'socialScoring', ref: 'Art. 5(1)(c)', label: 'Social scoring of people based on behaviour or personal traits, leading to unjustified or disproportionate detrimental treatment' },
    { id: 'crimePrediction', ref: 'Art. 5(1)(d)', label: 'Predicts the risk of a person committing a crime based solely on profiling or personality traits' },
    { id: 'faceScraping', ref: 'Art. 5(1)(e)', label: 'Builds or expands facial recognition databases through untargeted scraping of images from the internet or CCTV' },
    { id: 'emotionWork', ref: 'Art. 5(1)(f)', label: 'Infers emotions of people in the workplace or in education (not for medical or safety reasons)' },
    { id: 'bioCategorisation', ref: 'Art. 5(1)(g)', label: 'Biometric categorisation to infer race, political opinions, trade union membership, religious beliefs, sex life or sexual orientation' },
    { id: 'realtimeRBI', ref: 'Art. 5(1)(h)', label: 'Real-time remote biometric identification in publicly accessible spaces for law enforcement (outside the narrow exceptions)' },
    { id: 'nciiGeneration', ref: 'Art. 5 (added by Reg. 2026/1744)', label: 'Generates realistic non-consensual intimate images or videos of identifiable people ("nudifier" apps)', from: D.newBans },
    { id: 'csamGeneration', ref: 'Art. 5 (added by Reg. 2026/1744)', label: 'Generates child sexual abuse material', from: D.newBans }
  ];

  const ANNEX_III = [
    { id: 'bio-rbi', area: 'Biometrics', ref: 'Annex III, 1(a)', label: 'Remote biometric identification (not mere identity verification)' },
    { id: 'bio-cat', area: 'Biometrics', ref: 'Annex III, 1(b)', label: 'Biometric categorisation by sensitive or protected attributes' },
    { id: 'bio-emo', area: 'Biometrics', ref: 'Annex III, 1(c)', label: 'Emotion recognition' },
    { id: 'infra', area: 'Critical infrastructure', ref: 'Annex III, 2', label: 'Safety component in critical digital infrastructure, road traffic, or supply of water, gas, heating or electricity' },
    { id: 'edu-access', area: 'Education', ref: 'Annex III, 3(a)', label: 'Decides access or admission to education or vocational training' },
    { id: 'edu-eval', area: 'Education', ref: 'Annex III, 3(b)-(c)', label: 'Evaluates learning outcomes or assesses the level of education a person will receive' },
    { id: 'edu-proctor', area: 'Education', ref: 'Annex III, 3(d)', label: 'Monitors students for prohibited behaviour during tests' },
    { id: 'emp-recruit', area: 'Employment', ref: 'Annex III, 4(a)', label: 'Recruitment or selection: targeted job ads, filtering applications, evaluating candidates' },
    { id: 'emp-manage', area: 'Employment', ref: 'Annex III, 4(b)', label: 'Decisions on promotion, termination, task allocation, or monitoring and evaluating workers' },
    { id: 'svc-benefits', area: 'Essential services', ref: 'Annex III, 5(a)', label: 'Used by public authorities to assess eligibility for public benefits and services' },
    { id: 'svc-credit', area: 'Essential services', ref: 'Annex III, 5(b)', label: 'Creditworthiness assessment or credit scoring of natural persons (not fraud detection)' },
    { id: 'svc-insurance', area: 'Essential services', ref: 'Annex III, 5(c)', label: 'Risk assessment and pricing for life or health insurance' },
    { id: 'svc-emergency', area: 'Essential services', ref: 'Annex III, 5(d)', label: 'Evaluates or classifies emergency calls, dispatches emergency services, or triages patients' },
    { id: 'law', area: 'Law enforcement', ref: 'Annex III, 6', label: 'Used by or for law enforcement: victim risk, polygraphs, evidence reliability, re-offending risk, profiling in investigations' },
    { id: 'migration', area: 'Migration and borders', ref: 'Annex III, 7', label: 'Migration, asylum or border control: risk assessment, application examination, detection or identification' },
    { id: 'justice', area: 'Justice and democracy', ref: 'Annex III, 8(a)', label: 'Assists a judicial authority (or ADR) in researching and interpreting facts and law, or applying the law' },
    { id: 'elections', area: 'Justice and democracy', ref: 'Annex III, 8(b)', label: 'Intended to influence the outcome of an election or referendum, or voting behaviour' }
  ];

  const ART63 = [
    { id: 'narrow', ref: 'Art. 6(3)(a)', label: 'Performs a narrow procedural task' },
    { id: 'improve', ref: 'Art. 6(3)(b)', label: 'Improves the result of a previously completed human activity' },
    { id: 'patterns', ref: 'Art. 6(3)(c)', label: 'Detects decision-making patterns or deviations, without replacing or influencing the human assessment absent proper human review' },
    { id: 'preparatory', ref: 'Art. 6(3)(d)', label: 'Performs a preparatory task to an assessment relevant to an Annex III use case' }
  ];

  const TRANSPARENCY = [
    { id: 'chatbot', role: 'provider', ref: 'Art. 50(1)', label: 'Interacts directly with people (chatbot, voice agent)', duty: 'Tell people they are interacting with an AI system', detail: 'Build the disclosure into the design, unless it is obvious from the context.' },
    { id: 'synthetic', role: 'provider', ref: 'Art. 50(2)', label: 'Generates synthetic audio, images, video or text', duty: 'Mark outputs as AI-generated in a machine-readable, detectable way', detail: 'For example watermarks or metadata. Systems placed on the market before 2 Aug 2026 had until 2 Dec 2026.' },
    { id: 'emotionBio', role: 'deployer', ref: 'Art. 50(3)', label: 'Is used for emotion recognition or biometric categorisation of people', duty: 'Inform the people exposed to the system that it is operating', detail: 'Process their personal data in line with the GDPR.' },
    { id: 'deepfake', role: 'deployer', ref: 'Art. 50(4)', label: 'Produces deepfakes (realistic image, audio or video of real people, places or events)', duty: 'Disclose that the content is artificially generated or manipulated', detail: 'A lighter duty applies to evidently artistic, satirical or fictional works.' },
    { id: 'publicText', role: 'deployer', ref: 'Art. 50(4)', label: 'Publishes AI-generated text to inform the public on matters of public interest', duty: 'Disclose that the text is AI-generated', detail: 'Not needed if the text had human review and someone holds editorial responsibility.' }
  ];

  const TIERS = {
    'out-of-scope': { name: 'Outside the AI Act', short: 'Out of scope' },
    prohibited: { name: 'Prohibited practice', short: 'Prohibited' },
    'high-risk': { name: 'High-risk AI system', short: 'High risk' },
    limited: { name: 'Transparency obligations', short: 'Limited risk' },
    minimal: { name: 'Minimal risk', short: 'Minimal risk' }
  };

  const byId = (list, ids) => list.filter(x => (ids || []).includes(x.id));

  function defaults() {
    return {
      name: '', description: '',
      isAI: true,
      exclusion: 'none',      // none | military | research | personal | opensource
      euNexus: true,          // placed on EU market, put into service in EU, or output used in EU
      role: 'provider',       // provider | deployer | both
      providerInEU: true,
      sme: false,
      publicBody: false,      // public body or private entity providing public services
      prohibited: [],
      annexI: 'none',         // none | A | B
      annexIThirdParty: false,
      annexIII: [],
      art63: [],
      profiling: false,
      transparency: [],
      gpai: 'none'            // none | gpai | gpai-os | systemic
    };
  }

  function status(from, today) {
    if (!from) return { applies: true, label: 'Applies now' };
    return from <= today
      ? { applies: true, label: 'Applies now', from }
      : { applies: false, label: 'Applies from ' + fmt(from), from };
  }

  function fmt(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return d + ' ' + months[m - 1] + ' ' + y;
  }

  function classify(input, today) {
    const a = Object.assign(defaults(), input || {});
    today = today || LAW_REVIEWED;
    const reasons = [];
    const obligations = [];
    const notes = [];
    const isProvider = a.role === 'provider' || a.role === 'both';
    const isDeployer = a.role === 'deployer' || a.role === 'both';
    let hrRoute = null; // 'annexI-A' | 'annexI-B' | 'annexIII'
    let exempt = false;
    let gpaiFlag = null;
    const ob = (title, ref, who, from, detail) =>
      obligations.push({ title, ref, who, detail, status: status(from, today) });

    // ---- 1. Scope -------------------------------------------------------
    if (!a.isAI) {
      reasons.push({ text: 'The system does not meet the definition of an AI system: it does not infer from inputs how to generate outputs with some autonomy.', ref: 'Art. 3(1)' });
      return finish('out-of-scope');
    }
    if (!a.euNexus) {
      reasons.push({ text: 'The system is not placed on the EU market or put into service in the EU, and its output is not used in the EU.', ref: 'Art. 2(1)' });
      return finish('out-of-scope');
    }
    const prohibitedHits = byId(PROHIBITED, a.prohibited);
    const exclusionText = {
      military: ['Used exclusively for military, defence or national security purposes.', 'Art. 2(3)'],
      research: ['Developed and put into service solely for scientific research and development.', 'Art. 2(6)'],
      personal: ['Used by a natural person in a purely personal, non-professional activity.', 'Art. 2(10)']
    };
    if (exclusionText[a.exclusion]) {
      if (a.exclusion === 'personal' && isProvider) {
        notes.push({ text: 'The personal-use exclusion only covers deployers. As a provider you remain in scope.', ref: 'Art. 2(10)' });
      } else {
        reasons.push({ text: exclusionText[a.exclusion][0], ref: exclusionText[a.exclusion][1] });
        return finish('out-of-scope');
      }
    }

    // ---- 2. Prohibited practices ---------------------------------------
    if (prohibitedHits.length) {
      prohibitedHits.forEach(p => reasons.push({ text: p.label + '.', ref: p.ref }));
      ob('Do not place on the market, put into service or use this system in the EU', 'Art. 5', 'Provider and deployer',
        prohibitedHits.every(p => p.from) ? D.newBans : D.prohibitions,
        'Prohibited practices carry the highest fines: up to EUR 35 million or 7% of worldwide annual turnover, whichever is higher.');
      const futureBans = prohibitedHits.filter(p => p.from && p.from > today);
      if (futureBans.length) notes.push({ text: 'One or more of these bans was added by the Digital Omnibus and applies from ' + fmt(D.newBans) + '.', ref: 'Reg. (EU) 2026/1744' });
      addLiteracy();
      return finish('prohibited');
    }

    // Open-source exclusion only holds if nothing below catches the system
    const annexIIIHits = byId(ANNEX_III, a.annexIII);
    const transHits = byId(TRANSPARENCY, a.transparency);

    // ---- 3. High-risk ---------------------------------------------------
    let tier = 'minimal';

    if (a.annexI !== 'none' && a.annexIThirdParty) {
      hrRoute = a.annexI === 'A' ? 'annexI-A' : 'annexI-B';
      reasons.push({ text: 'The system is a product, or the safety component of a product, covered by EU harmonisation legislation in Annex I, Section ' + a.annexI + ', and needs third-party conformity assessment.', ref: 'Art. 6(1), Annex I' });
    } else if (a.annexI !== 'none') {
      notes.push({ text: 'Annex I products are only high-risk when the product needs third-party conformity assessment under its sectoral law. Self-certified products are not caught by Art. 6(1).', ref: 'Art. 6(1)(b)' });
    }

    if (!hrRoute && annexIIIHits.length) {
      const art63Hits = byId(ART63, a.art63);
      annexIIIHits.forEach(h => reasons.push({ text: 'Listed use case: ' + h.label.charAt(0).toLowerCase() + h.label.slice(1) + '.', ref: h.ref }));
      if (a.profiling) {
        reasons.push({ text: 'The system profiles natural persons, so the Art. 6(3) exemption can never apply.', ref: 'Art. 6(3), last subparagraph' });
        hrRoute = 'annexIII';
      } else if (art63Hits.length) {
        exempt = true;
        art63Hits.forEach(h => reasons.push({ text: 'Exemption claimed: ' + h.label.charAt(0).toLowerCase() + h.label.slice(1) + ', posing no significant risk of harm.', ref: h.ref }));
      } else {
        hrRoute = 'annexIII';
      }
    }

    if (hrRoute) tier = 'high-risk';
    else if (transHits.length) tier = 'limited';

    if (a.exclusion === 'opensource') {
      if (tier === 'minimal' && !exempt) {
        reasons.push({ text: 'Released under a free and open-source licence, and not high-risk, prohibited or subject to Art. 50.', ref: 'Art. 2(12)' });
        if (a.gpai === 'none') return finish('out-of-scope');
      } else {
        notes.push({ text: 'The open-source exclusion does not apply to high-risk systems, prohibited practices or systems subject to Art. 50.', ref: 'Art. 2(12)' });
      }
    }

    // ---- 4. Obligations -------------------------------------------------
    if (hrRoute === 'annexIII' || hrRoute === 'annexI-A') {
      const from = hrRoute === 'annexIII' ? D.annexIII : D.annexI;
      if (hrRoute === 'annexIII') notes.push({ text: 'Systems placed on the market before ' + fmt(D.annexIII) + ' are only caught if significantly changed afterwards. Public authorities using such legacy systems must comply by ' + fmt(D.publicLegacy) + '.', ref: 'Art. 111(2)' });
      if (hrRoute === 'annexI-A') notes.push({ text: 'Where the Annex I sectoral law already sets equivalent or stricter AI requirements, the Commission can limit how the AI Act requirements apply.', ref: 'Reg. (EU) 2026/1744' });
      if (isProvider) {
        ob('Risk management system across the whole lifecycle', 'Art. 9', 'Provider', from, 'Identify, evaluate and mitigate foreseeable risks to health, safety and fundamental rights; test before release.');
        ob('Data governance for training, validation and test data', 'Art. 10', 'Provider', from, 'Data must be relevant, representative and examined for bias. Special-category data may be processed only where strictly necessary for bias detection, with safeguards.');
        ob('Technical documentation', 'Art. 11, Annex IV', 'Provider', from, a.sme ? 'SMEs and small mid-caps may use the simplified documentation form.' : 'Drawn up before placing on the market and kept up to date.');
        ob('Automatic logging of events', 'Art. 12', 'Provider', from, 'Logs must allow traceability of the system\'s functioning.');
        ob('Instructions for use and transparency to deployers', 'Art. 13', 'Provider', from, 'Capabilities, limitations, accuracy metrics and human oversight measures.');
        ob('Human oversight by design', 'Art. 14', 'Provider', from, 'People overseeing the system must be able to understand, interpret, override and stop it.');
        ob('Accuracy, robustness and cybersecurity', 'Art. 15', 'Provider', from, 'Declared accuracy levels, resilience to errors and to attacks such as data poisoning.');
        ob('Quality management system', 'Art. 17', 'Provider', from, a.sme ? 'Can be implemented proportionately for SMEs and small mid-caps.' : 'Documented policies, procedures and instructions.');
        ob('Conformity assessment, EU declaration of conformity and CE marking', 'Art. 43, 47, 48', 'Provider', from, hrRoute === 'annexI-A' ? 'Integrated into the product\'s existing sectoral conformity assessment.' : 'Most Annex III systems use internal control (Annex VI).');
        if (hrRoute === 'annexIII') ob('Register the system in the EU database', 'Art. 49(1)', 'Provider', from, 'Before placing on the market or putting into service.');
        ob('Post-market monitoring and serious incident reporting', 'Art. 72, 73', 'Provider', from, 'Collect performance data in use; report serious incidents to market surveillance authorities.');
        if (!a.providerInEU) ob('Appoint an authorised representative in the EU', 'Art. 22', 'Provider', from, 'Required for providers established outside the EU.');
      }
      if (isDeployer) {
        ob('Use the system according to its instructions, with competent human oversight', 'Art. 26(1)-(2)', 'Deployer', from, 'Assign oversight to people with the necessary competence, training and authority.');
        ob('Check input data and monitor operation', 'Art. 26(4)-(5)', 'Deployer', from, 'Make sure input data is relevant and representative; suspend use and inform the provider if risks emerge.');
        ob('Keep automatically generated logs for at least six months', 'Art. 26(6)', 'Deployer', from, null);
        if (annexIIIHits.some(h => h.id.startsWith('emp-'))) ob('Inform workers and their representatives before workplace use', 'Art. 26(7)', 'Deployer', from, null);
        if (hrRoute === 'annexIII') ob('Inform people that they are subject to the system when it makes or assists decisions about them', 'Art. 26(11)', 'Deployer', from, null);
        if (hrRoute === 'annexIII') ob('Explain individual decisions on request', 'Art. 86', 'Deployer', from, 'Affected people may ask for a clear explanation of the role the AI system played in a decision.');
        ob('Use the provider\'s information for your GDPR data protection impact assessment', 'Art. 26(9); GDPR Art. 35', 'Deployer', from, null);
        const needsFRIA = hrRoute === 'annexIII' && (a.publicBody || annexIIIHits.some(h => h.id === 'svc-credit' || h.id === 'svc-insurance'));
        if (needsFRIA) ob('Fundamental rights impact assessment before first use', 'Art. 27', 'Deployer', from, 'Required for public bodies and private entities providing public services, and for credit scoring and life or health insurance pricing. Can build on an existing DPIA.');
        if (a.publicBody && hrRoute === 'annexIII') ob('Register your use in the EU database', 'Art. 49(3)', 'Deployer', from, 'Applies to public authorities and EU institutions.');
        notes.push({ text: 'A deployer becomes a provider if it puts its own name or trademark on the system, substantially modifies it, or changes its intended purpose so that it becomes high-risk.', ref: 'Art. 25(1)' });
      }
    }

    if (hrRoute === 'annexI-B') {
      notes.push({ text: 'For Annex I, Section B products (e.g. vehicles, aviation, rail, marine equipment and, since the Omnibus, machinery), the AI Act requirements reach you through the sectoral legislation, not directly.', ref: 'Art. 2(2), Art. 102-109' });
      ob('Meet the high-risk requirements as incorporated into your sectoral type-approval or safety rules', 'Art. 2(2), Art. 8-15', isProvider ? 'Provider' : 'Deployer', D.annexI, 'Track the delegated and implementing acts under the relevant sectoral law.');
    }

    if (exempt) {
      notes.push({ text: 'The exemption is a self-assessment. Market surveillance authorities can challenge it, and a wrong assessment can lead to fines.', ref: 'Art. 80' });
      if (isProvider) {
        ob('Document the assessment that the system is not high-risk, before placing it on the market', 'Art. 6(4)', 'Provider', D.annexIII, 'Provide it to national authorities on request.');
        ob('Register the system in the EU database (simplified procedure)', 'Art. 6(4), Art. 49(2)', 'Provider', D.annexIII, 'The Digital Omnibus kept this duty, with reduced information requirements.');
      }
      if (isDeployer && !isProvider) notes.push({ text: 'Ask your provider for its Art. 6(4) assessment and check the system\'s EU database registration.', ref: 'Art. 6(4)' });
    }

    transHits.forEach(t => {
      const applies = t.role === 'provider' ? isProvider : isDeployer;
      if (applies) ob(t.duty, t.ref, t.role === 'provider' ? 'Provider' : 'Deployer', D.transparency, t.detail);
      else notes.push({ text: 'The ' + t.role + ' of this system must: ' + t.duty.charAt(0).toLowerCase() + t.duty.slice(1) + '.', ref: t.ref });
      reasons.push({ text: 'Triggers a transparency duty: ' + t.label.charAt(0).toLowerCase() + t.label.slice(1) + '.', ref: t.ref });
    });

    // ---- 5. General-purpose AI model overlay ----------------------------
    if (a.gpai !== 'none') {
      if (!isProvider) {
        notes.push({ text: 'GPAI model obligations fall on the model provider. As a downstream deployer, you are entitled to the documentation the provider must supply.', ref: 'Art. 53(1)(b)' });
      } else {
        gpaiFlag = a.gpai;
        const legacy = 'Models placed on the market before 2 Aug 2025 have until ' + fmt(D.gpaiLegacy) + '.';
        reasons.push({ text: a.gpai === 'systemic' ? 'You provide a general-purpose AI model with systemic risk (presumed above 10^25 FLOPs of training compute).' : 'You provide a general-purpose AI model.', ref: a.gpai === 'systemic' ? 'Art. 51' : 'Art. 3(63)' });
        if (a.gpai !== 'gpai-os') {
          ob('Technical documentation of the model for the AI Office', 'Art. 53(1)(a), Annex XI', 'GPAI provider', D.gpai, legacy);
          ob('Information and documentation for downstream providers', 'Art. 53(1)(b), Annex XII', 'GPAI provider', D.gpai, null);
        }
        ob('Copyright compliance policy, including text-and-data-mining opt-outs', 'Art. 53(1)(c)', 'GPAI provider', D.gpai, 'Applies to open-source models too.');
        ob('Public summary of training content (Commission template)', 'Art. 53(1)(d)', 'GPAI provider', D.gpai, 'Applies to open-source models too.');
        if (a.gpai === 'systemic') {
          ob('Model evaluation, adversarial testing and systemic risk mitigation', 'Art. 55(1)(a)-(b)', 'GPAI provider', D.gpai, null);
          ob('Serious incident tracking and reporting to the AI Office', 'Art. 55(1)(c)', 'GPAI provider', D.gpai, null);
          ob('Adequate cybersecurity for the model and its infrastructure', 'Art. 55(1)(d)', 'GPAI provider', D.gpai, null);
        }
        if (!a.providerInEU) ob('Appoint an authorised representative in the EU', 'Art. 54', 'GPAI provider', D.gpai, a.gpai === 'gpai-os' ? 'Not required for open-source models without systemic risk.' : null);
        notes.push({ text: 'Signing the General-Purpose AI Code of Practice is a recognised way to demonstrate compliance.', ref: 'Art. 56' });
      }
    }

    addLiteracy();
    return finish(tier);

    function addLiteracy() {
      ob('Take measures to support AI literacy of staff who operate the system', 'Art. 4', isProvider && isDeployer ? 'Provider and deployer' : isProvider ? 'Provider' : 'Deployer', D.literacy,
        'Revised by the Digital Omnibus: an organisational duty to support literacy, not a guaranteed level for each person.');
    }

    function finish(t) {
      const res = {
        tier: t,
        tierName: TIERS[t].name,
        tierShort: TIERS[t].short,
        highRiskRoute: hrRoute,
        art63Exempt: exempt,
        gpai: gpaiFlag,
        reasons, obligations, notes,
        lawReviewed: LAW_REVIEWED
      };
      return res;
    }
  }

  function toMarkdown(a, r) {
    const lines = [];
    lines.push('# EU AI Act classification: ' + (a.name || 'Unnamed system'));
    if (a.description) lines.push('', a.description);
    lines.push('', '**Result:** ' + r.tierName + (r.art63Exempt ? ' (Annex III use case, Art. 6(3) exemption claimed)' : '') + (r.gpai ? ' + GPAI model obligations' : ''));
    lines.push('**Role:** ' + a.role + '  ', '**Law reviewed:** ' + fmt(r.lawReviewed) + ' (AI Act as amended by Reg. (EU) 2026/1744)');
    lines.push('', '## Why');
    r.reasons.forEach(x => lines.push('- ' + x.text + ' (' + x.ref + ')'));
    if (r.obligations.length) {
      lines.push('', '## Obligations');
      r.obligations.forEach(o => lines.push('- **' + o.title + '** (' + o.ref + ') | ' + o.who + ' | ' + o.status.label + (o.detail ? '\n  ' + o.detail : '')));
    }
    if (r.notes.length) {
      lines.push('', '## Notes');
      r.notes.forEach(n => lines.push('- ' + n.text + ' (' + n.ref + ')'));
    }
    lines.push('', '_Generated by the EU AI Act risk classifier. A screening aid, not legal advice._');
    return lines.join('\n');
  }

  const api = { classify, toMarkdown, defaults, fmt, DATES: D, PROHIBITED, ANNEX_III, ART63, TRANSPARENCY, TIERS, LAW_REVIEWED };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AIAct = api;
})(typeof self !== 'undefined' ? self : this);

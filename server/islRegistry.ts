export interface IslSequenceRecord {
  sequenceId: string;
  language: 'ISL';
  concept: string;
  keywords: string[];
  islContentRef: string;
  animationAssetRef: string | null;
  validationStatus: 'verified' | 'pending_review';
  source: string;
  reviewedBy: string;
  notes: string;
}

/**
 * Structured Indian Sign Language (ISL) v1 Sequence Registry.
 *
 * Language Policy (strictly enforced):
 * - Version 1 supports Indian Sign Language (ISL) ONLY.
 * - Version 2 roadmap may add ASL and BSL only.
 * - Never substitutes ASL/BSL gestures as ISL.
 * - Never generates or invents fake ISL animations from English words.
 * - `animationAssetRef` remains null until a human-authored, linguistically validated
 *   ISL motion-capture or video clip is registered.
 */
export const ISL_SEQUENCE_REGISTRY: IslSequenceRecord[] = [
  {
    sequenceId: 'ISL-EDU-0001',
    language: 'ISL',
    concept: 'Welcome to class / Classroom greeting',
    keywords: ['welcome', 'good morning', 'classroom', 'hello class'],
    islContentRef: 'ISLRTC-CORPUS-REF-GREETING-01',
    animationAssetRef: null,
    validationStatus: 'pending_review',
    source: 'ISLRTC Indian Sign Language Dictionary Reference Schema',
    reviewedBy: 'Awaiting certified ISL interpreter sign-off & motion-capture asset',
    notes:
      'Metadata record structured for human-recorded ISL greeting asset. Prototype neutral avatar only until validated animation clip is attached.',
  },
  {
    sequenceId: 'ISL-EDU-0002',
    language: 'ISL',
    concept: 'Question / Ask a question',
    keywords: ['question', 'ask', 'doubt', 'clarification'],
    islContentRef: 'ISLRTC-CORPUS-REF-QUESTION-02',
    animationAssetRef: null,
    validationStatus: 'pending_review',
    source: 'ISLRTC Indian Sign Language Dictionary Reference Schema',
    reviewedBy: 'Awaiting certified ISL interpreter sign-off & motion-capture asset',
    notes:
      'Classroom participation cue. Requires certified ISL linguist review and recorded skeletal motion clip before marking verified.',
  },
  {
    sequenceId: 'ISL-EDU-0003',
    language: 'ISL',
    concept: 'Photosynthesis / Plant energy',
    keywords: ['photosynthesis', 'sunlight', 'chlorophyll', 'plant'],
    islContentRef: 'ISLRTC-STEM-BIO-014',
    animationAssetRef: null,
    validationStatus: 'pending_review',
    source: 'Indian Sign Language STEM Glossary (Reference Entry)',
    reviewedBy: 'Awaiting certified ISL STEM interpreter motion-capture asset',
    notes:
      'Domain-specific STEM glossary entry registered in SignBridge schema. No synthetic gesture playback is generated.',
  },
  {
    sequenceId: 'ISL-EDU-0004',
    language: 'ISL',
    concept: 'Algorithm / Step-by-step process',
    keywords: ['algorithm', 'step by step', 'sorting', 'computation'],
    islContentRef: 'ISLRTC-STEM-CS-009',
    animationAssetRef: null,
    validationStatus: 'pending_review',
    source: 'Indian Sign Language STEM Glossary (Reference Entry)',
    reviewedBy: 'Awaiting certified ISL STEM interpreter motion-capture asset',
    notes:
      'Structured slot ready for validated human-authored GLTF/BVH skeletal ISL animation or interpreter video.',
  },
  {
    sequenceId: 'ISL-EDU-0005',
    language: 'ISL',
    concept: 'Summary / Key review points',
    keywords: ['summary', 'review', 'important', 'remember'],
    islContentRef: 'ISLRTC-CORPUS-REF-SUMMARY-05',
    animationAssetRef: null,
    validationStatus: 'pending_review',
    source: 'ISLRTC Indian Sign Language Dictionary Reference Schema',
    reviewedBy: 'Awaiting certified ISL interpreter sign-off & motion-capture asset',
    notes:
      'Classroom recap marker. Displayed strictly as unavailable until a validated ISL motion asset is uploaded.',
  },
];

export const ISL_LANGUAGE_POLICY = {
  currentVersion: 'v1',
  supportedLanguages: ['ISL'] as const,
  plannedV2Languages: ['ASL', 'BSL'] as const,
  unavailableMessage: 'ISL interpretation for this content is not yet available.',
  prototypeNotice:
    'Prototype Neutral Avatar — No validated human-authored ISL motion asset is attached yet. SignBridge never generates synthetic or invented ISL gestures.',
};

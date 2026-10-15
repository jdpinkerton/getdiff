import type { TagCategory } from '@/shared/types';

/**
 * Deterministic keyword taxonomy used by the heuristic engine (and as a
 * safety net for LLM output). Each rule fires when any keyword appears in a
 * FeedEvent's caption, hashtags, author or advertiser (case-insensitive).
 */
export interface TaxonomyRule {
  label: string;
  category: TagCategory;
  keywords: string[];
}

export const TAXONOMY: TaxonomyRule[] = [
  // ── Interests ────────────────────────────────────────────────────────────
  { label: 'Software Engineering', category: 'interest', keywords: ['coding', 'developer', 'programming', 'typescript', 'javascript', 'python', 'devops', 'kubernetes', 'leetcode', 'techtok', 'swe', 'pull request', 'standup', 'jira', 'oncall', 'on-call', 'refactor', 'deploy'] },
  { label: 'Tech Industry / Layoffs', category: 'interest', keywords: ['layoff', 'layoffs', 'severance', 'rto', 'return to office', 'big tech', 'faang', 'startup', 'stock options', 'rsu'] },
  { label: 'Outdoors & Hiking', category: 'interest', keywords: ['hiking', 'hike', 'trail', '14er', 'fourteener', 'camping', 'backpacking', 'rockies', 'mountains', 'outdoors', 'rei'] },
  { label: 'Skiing & Snowboarding', category: 'interest', keywords: ['ski', 'skiing', 'snowboard', 'epic pass', 'ikon', 'powder', 'breckenridge', 'vail'] },
  { label: 'Craft Beer & Coffee', category: 'interest', keywords: ['craft beer', 'ipa', 'brewery', 'pour over', 'espresso', 'coffee'] },
  { label: 'Personal Finance', category: 'interest', keywords: ['401k', 'roth', 'index fund', 'fire movement', 'budget', 'savings', 'investing', 'stocks', 'mortgage rates', 'net worth'] },
  { label: 'Anime & Manga', category: 'interest', keywords: ['anime', 'manga', 'jjk', 'jujutsu', 'one piece', 'chainsaw man', 'otaku', 'cosplay', 'crunchyroll', 'shonen', 'manhwa', 'webtoon'] },
  { label: 'Fitness & Gym Culture', category: 'interest', keywords: ['gym', 'gymtok', 'lifting', 'new pr', 'deadlift', 'squat', 'bench', 'gains', 'bulk', 'cut', 'hypertrophy', 'workout', 'leg day', 'calisthenics'] },
  { label: 'Supplements & Nutrition', category: 'interest', keywords: ['protein', 'creatine', 'pre-workout', 'preworkout', 'macros', 'whey', 'meal prep'] },
  { label: 'Gaming', category: 'interest', keywords: ['gaming', 'gamer', 'twitch', 'valorant', 'fortnite', 'steam', 'genshin', 'controller', 'ps5'] },
  { label: 'K-Pop & Music Fandom', category: 'interest', keywords: ['kpop', 'k-pop', 'bts', 'stray kids', 'concert', 'fancam', 'photocard'] },
  { label: 'Streetwear & Fashion', category: 'interest', keywords: ['streetwear', 'sneakers', 'fit check', 'outfit', 'ootd', 'thrift', 'haul'] },
  { label: 'Home & Real Estate', category: 'interest', keywords: ['first home', 'home buying', 'zillow', 'realtor', 'house hunting', 'renovation', 'condo'] },
  { label: 'Wellness & Mindfulness', category: 'interest', keywords: ['meditation', 'mindfulness', 'therapy', 'journaling', 'self care', 'selfcare', 'breathwork', 'yoga'] },

  // ── Psychographic ────────────────────────────────────────────────────────
  { label: 'Burnout / Work Stress', category: 'psychographic', keywords: ['burnout', 'burned out', 'burnt out', 'exhausted', 'quiet quitting', 'sunday scaries', 'toxic job', 'overworked', 'cant do this', 'need a break', 'corporate'] },
  { label: 'Loneliness / Social Isolation', category: 'psychographic', keywords: ['lonely', 'no friends', 'alone', 'isolation', 'making friends', 'introvert'] },
  { label: 'Self-Improvement Drive', category: 'psychographic', keywords: ['discipline', 'grindset', 'self improvement', 'glow up', 'glowup', 'motivation', 'habits', 'level up', 'sigma', '5am'] },
  { label: 'Body Image Sensitivity', category: 'psychographic', keywords: ['body check', 'physique', 'skinny', 'transformation', 'before and after', 'insecure', 'shredded'] },
  { label: 'Escapism', category: 'psychographic', keywords: ['comfort show', 'escape', 'isekai', 'cozy', 'rewatch', 'dissociate'] },
  { label: 'Financial Anxiety', category: 'psychographic', keywords: ['cant afford', 'rent is', 'broke', 'inflation', 'cost of living', 'paycheck to paycheck', 'student loans', 'debt'] },
  { label: 'Career Change Ideation', category: 'psychographic', keywords: ['career change', 'quit my job', 'new career', 'side hustle', 'pivot', 'resign'] },

  // ── Demographic signals ──────────────────────────────────────────────────
  { label: 'Lives in Denver / Colorado', category: 'demographic', keywords: ['denver', 'colorado', 'boulder', 'rino', 'i-70', 'red rocks', '5280'] },
  { label: 'Millennial (28–38)', category: 'demographic', keywords: ['millennial', '401k', 'mortgage', 'back pain', 'turning 30', 'in my 30s', 'early 30s', 'thirties', 'wedding season', 'elder millennial', 'first home'] },
  { label: 'Gen Z (18–24)', category: 'demographic', keywords: ['gen z', 'genz', 'college', 'dorm', 'finals week', 'freshman', 'no cap', 'slay', 'its giving', 'roommate', 'lowkey'] },
  { label: 'Student', category: 'demographic', keywords: ['college', 'student', 'dorm', 'finals', 'campus', 'study with me', 'class'] },
  { label: 'Salaried Professional', category: 'demographic', keywords: ['salary', 'manager', 'promotion', 'performance review', 'corporate', 'standup', 'oncall'] },

  // ── Commercial segments ──────────────────────────────────────────────────
  { label: 'In-Market: Mental Health Apps', category: 'commercial', keywords: ['betterhelp', 'calm', 'headspace', 'talkspace', 'online therapy'] },
  { label: 'In-Market: Outdoor Gear', category: 'commercial', keywords: ['rei', 'patagonia', 'arcteryx', "arc'teryx", 'the north face', 'yeti'] },
  { label: 'In-Market: Career / Upskilling', category: 'commercial', keywords: ['bootcamp', 'coursera', 'linkedin premium', 'certification', 'resume', 'job search'] },
  { label: 'In-Market: Fintech / Investing', category: 'commercial', keywords: ['robinhood', 'wealthfront', 'betterment', 'credit card', 'sofi', 'high yield'] },
  { label: 'In-Market: Supplements', category: 'commercial', keywords: ['gymshark', 'myprotein', 'ghost', 'c4', 'optimum nutrition', 'bloom'] },
  { label: 'In-Market: Anime Streaming & Merch', category: 'commercial', keywords: ['crunchyroll', 'funimation', 'hot topic', 'figure', 'merch', 'blind box'] },
  { label: 'In-Market: Fast Fashion', category: 'commercial', keywords: ['shein', 'temu', 'zara', 'h&m', 'tiktok shop'] },
  { label: 'In-Market: Food Delivery', category: 'commercial', keywords: ['doordash', 'ubereats', 'uber eats', 'grubhub', 'hellofresh', 'factor meals'] },
  { label: 'In-Market: Gaming Hardware', category: 'commercial', keywords: ['razer', 'logitech', 'steelseries', 'gaming chair', 'secretlab', 'nvidia'] },
];

/** Maps winning demographic tags to profile fields. */
export const DEMOGRAPHIC_HINTS: Record<string, Partial<Record<'ageRange' | 'location' | 'lifeStage' | 'incomeBracket', string>>> = {
  'Lives in Denver / Colorado': { location: 'Denver, CO metro' },
  'Millennial (28–38)': { ageRange: '28–38', lifeStage: 'Early-career homeowner-aspirant' },
  'Gen Z (18–24)': { ageRange: '18–24' },
  Student: { lifeStage: 'College student', incomeBracket: '< $25k (student)' },
  'Salaried Professional': { incomeBracket: '$90k–$160k', lifeStage: 'Mid-career professional' },
};

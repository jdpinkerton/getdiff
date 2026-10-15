import JSZip from 'jszip';

/**
 * Generates a realistic synthetic TikTok GDPR export matching the
 * "Persona A: Burned-out Denver Tech Worker" profile.
 * Creates over 450 browsing events clustered around realistic hours
 * (morning wake-up scroll, lunch break, and late-night doomscrolling).
 */

export function buildSampleTikTokData(): Record<string, unknown> {
  const now = Date.now();
  const dayMs = 86400000;
  const history: Array<{ Date: string; VideoLink: string }> = [];

  // Generate 450 video views over the past 45 days
  for (let i = 0; i < 450; i++) {
    // Days ago: 0 to 44
    const daysAgo = Math.floor(Math.random() * 45);
    // Hourly distribution: high probability at 21-23 (night), 7-8 (morning), 12-13 (lunch)
    const roll = Math.random();
    let hour: number;
    if (roll < 0.5) {
      // 50% late night doomscrolling (21:00 - 01:00)
      hour = (21 + Math.floor(Math.random() * 5)) % 24;
    } else if (roll < 0.75) {
      // 25% morning wake-up (07:00 - 09:00)
      hour = 7 + Math.floor(Math.random() * 2);
    } else {
      // 25% lunch & afternoon (12:00 - 18:00)
      hour = 12 + Math.floor(Math.random() * 6);
    }

    const minute = Math.floor(Math.random() * 60);
    const second = Math.floor(Math.random() * 60);

    const targetDate = new Date(now - daysAgo * dayMs);
    targetDate.setHours(hour, minute, second);

    const year = targetDate.getFullYear();
    const month = String(targetDate.getMonth() + 1).padStart(2, '0');
    const d = String(targetDate.getDate()).padStart(2, '0');
    const h = String(targetDate.getHours()).padStart(2, '0');
    const m = String(targetDate.getMinutes()).padStart(2, '0');
    const s = String(targetDate.getSeconds()).padStart(2, '0');

    history.push({
      Date: `${year}-${month}-${d} ${h}:${m}:${s}`,
      VideoLink: `https://www.tiktok.com/@creator/video/${7300000000000000000n + BigInt(i)}`,
    });
  }

  // Sort chronologically
  history.sort((a, b) => new Date(a.Date).getTime() - new Date(b.Date).getTime());

  return {
    Profile: {
      'Profile Information': {
        ProfileMap: {
          userName: 'denver_dev_303',
          nickName: 'Alex K.',
          bioDescription: 'Backend SWE in Denver. Colorado trail enthusiast.',
        },
      },
    },
    'Ads and data': {
      'Inferred Interests': {
        'Interest List': [
          'Software Development',
          'Hiking & Camping',
          'Outdoor Recreation',
          'Craft Beer',
          'Personal Finance & Investing',
          'Coffee & Tea',
          'Snow Sports & Skiing',
          'Tech Gadgets',
          'Pop Culture & Memes',
        ],
      },
      'Advertiser List': {
        Advertisers: [
          'BetterHelp',
          'Calm',
          'REI Co-op',
          'Patagonia',
          'Coursera',
          'DoorDash',
          'Zillow',
          'The North Face',
          'Epic Pass',
          'Wealthfront',
        ],
      },
    },
    Activity: {
      'Video Browsing History': {
        VideoList: history,
      },
      'Favorite Videos': {
        FavoriteVideoList: history.slice(0, 15),
      },
    },
  };
}

export async function generateSampleArchiveZip(): Promise<Blob> {
  const data = buildSampleTikTokData();
  const zip = new JSZip();
  const folder = zip.folder('TikTok_Data_Synthetic');
  folder?.file('user_data.json', JSON.stringify(data, null, 2));
  return await zip.generateAsync({ type: 'blob' });
}

export async function triggerSampleArchiveDownload(): Promise<void> {
  const blob = await generateSampleArchiveZip();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'sample-tiktok-export.zip';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

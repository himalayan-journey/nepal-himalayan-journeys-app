import { PackageCategoryRecord } from '../types';

export const DEFAULT_PACKAGE_CATEGORIES: PackageCategoryRecord[] = [
  {
    id: 'cat-nepal-holiday',
    slug: 'nepal-holiday',
    name: 'Nepal Holiday Packages',
    description: 'Balanced multi-city journeys spanning Himalayan foothills, heritage valleys, and lakes.',
    parentCategory: 'tour',
    order: 1,
  },
  {
    id: 'cat-cultural-heritage',
    slug: 'cultural-heritage',
    name: 'Cultural and Heritage Tours',
    description: 'Living Newar courtyards, ancient temples, craft cooperatives, and regional festivals.',
    parentCategory: 'tour',
    order: 2,
  },
  {
    id: 'cat-family-holiday',
    slug: 'family-holiday',
    name: 'Family Holiday Packages',
    description: 'Gentle pacing, comfortable transfers, and engaging cultural and wildlife experiences for all ages.',
    parentCategory: 'tour',
    order: 3,
  },
  {
    id: 'cat-honeymoon',
    slug: 'honeymoon',
    name: 'Honeymoon Packages',
    description: 'Private lakeside retreats, boutique heritage stays, and scenic mountain sunrises for couples.',
    parentCategory: 'tour',
    order: 4,
  },
  {
    id: 'cat-luxury',
    slug: 'luxury',
    name: 'Luxury Tours',
    description: 'Curated boutique properties, private vehicles, domestic flights, and dedicated local hosts.',
    parentCategory: 'tour',
    order: 5,
  },
  {
    id: 'cat-wildlife-safari',
    slug: 'wildlife-safari',
    name: 'Wildlife Safari Packages',
    description: 'Naturalist-led safaris, canoe drifts, and conservation-focused stays in Nepal’s Terai plains.',
    parentCategory: 'wildlife',
    order: 6,
  },
  {
    id: 'cat-pilgrimage',
    slug: 'pilgrimage',
    name: 'Pilgrimage Tours',
    description: 'Thoughtful Buddhist and Hindu journeys linking Lumbini, Pashupatinath, Janakpur, and Muktinath.',
    parentCategory: 'pilgrimage',
    order: 7,
  },
  {
    id: 'cat-spiritual-wellness',
    slug: 'spiritual-wellness',
    name: 'Spiritual and Wellness Tours',
    description: 'Quiet monastery visits, gentle ridge walks, meditation mornings, and restorative valley stays.',
    parentCategory: 'pilgrimage',
    order: 8,
  },
  {
    id: 'cat-adventure',
    slug: 'adventure',
    name: 'Adventure Tours',
    description: 'Guided trekking, river rafting, tandem paragliding, mountain biking, and active Himalayan routes.',
    parentCategory: 'adventure',
    order: 9,
  },
  {
    id: 'cat-international',
    slug: 'international',
    name: 'International Tours',
    description: 'Regional Himalayan extensions connecting Nepal with Bhutan and neighboring cultural corridors.',
    parentCategory: 'international',
    order: 10,
  },
  {
    id: 'cat-group',
    slug: 'group',
    name: 'Group Tours',
    description: 'Structured small-group departures ideal for friends, clubs, and corporate travel teams.',
    parentCategory: 'trekking',
    order: 11,
  },
  {
    id: 'cat-customized',
    slug: 'customized',
    name: 'Customized Tours',
    description: 'Flexible private itineraries tailored around your preferred dates, pace, and comfort tier.',
    parentCategory: 'tour',
    order: 12,
  },
];

export function getPackageCategoryName(
  slug: string | undefined,
  categories: PackageCategoryRecord[],
): string {
  if (!slug) return '';
  const match = categories.find((c) => c.slug === slug);
  return match?.name ?? slug;
}

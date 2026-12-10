// Sample data so the app works without a PlayStation account.
// The games are made up; the shapes match what PSN's trophy API returns.
const t = (id, type, name, detail, rate, earned = false, hidden = false) => ({
  trophyId: id, trophyType: type, trophyName: name, trophyDetail: detail,
  trophyEarnedRate: String(rate), earned, trophyHidden: hidden, trophyGroupId: "default",
});

export const DEMO_TITLES = [
  {
    npCommunicationId: "DEMO00001_00", npServiceName: "trophy2", trophyTitleName: "Lantern Hollow",
    trophyTitlePlatform: "PS5", progress: 31,
    definedTrophies: { bronze: 22, silver: 6, gold: 3, platinum: 1 },
    earnedTrophies: { bronze: 9, silver: 2, gold: 0, platinum: 0 },
  },
  {
    npCommunicationId: "DEMO00002_00", npServiceName: "trophy", trophyTitleName: "Skyline Couriers",
    trophyTitlePlatform: "PS4", progress: 8,
    definedTrophies: { bronze: 10, silver: 3, gold: 1, platinum: 1 },
    earnedTrophies: { bronze: 2, silver: 0, gold: 0, platinum: 0 },
  },
];

export const DEMO_TROPHIES = {
  DEMO00001_00: [
    t(0, "platinum", "Keeper of the Hollow", "Unlock every other trophy.", 2.1),
    t(1, "bronze", "First Light", "Light your first lantern.", 92.4, true),
    t(2, "bronze", "Into the Woods", "Finish the prologue.", 88.0, true),
    t(3, "bronze", "Tinkerer", "Upgrade any tool once.", 71.3, true),
    t(4, "bronze", "Fisherman's Friend", "Catch 10 fish.", 44.8, true),
    t(5, "bronze", "Night Owl", "Stay awake until dawn in-game.", 39.2, true),
    t(6, "bronze", "Pathfinder", "Discover 15 map locations.", 52.6, true),
    t(7, "bronze", "Good Neighbour", "Complete 5 villager requests.", 47.1, true),
    t(8, "bronze", "Pocket Full of Seeds", "Plant 25 seeds.", 58.9, true),
    t(9, "bronze", "Mushroom Hunter", "Collect every mushroom type.", 12.4),
    t(10, "bronze", "Don't Look Down", "Cross the Wind Bridge without stopping.", 22.7),
    t(11, "bronze", "Pet the Fox", "Pet the fox in the old mill.", 33.5, false, true),
    t(12, "bronze", "Collector", "Fill one page of the journal.", 41.0, true),
    t(13, "bronze", "Patient Angler", "Catch the Old Pike.", 9.8),
    t(14, "bronze", "Chapter Two", "Finish Chapter 2.", 61.2),
    t(15, "bronze", "Chapter Three", "Finish Chapter 3.", 49.7),
    t(16, "bronze", "Quick Hands", "Win the festival sorting game.", 18.3),
    t(17, "bronze", "Bookworm", "Read every note in the library.", 15.9),
    t(18, "bronze", "Snowed In", "Survive a blizzard night.", 27.4),
    t(19, "bronze", "Lucky Star", "Find a shooting-star shard.", 24.0),
    t(20, "bronze", "Patchwork", "Repair the old bridge.", 55.5),
    t(21, "bronze", "Speed Demon", "Finish the chapter 1 race under 2 minutes.", 6.2),
    t(22, "bronze", "Night Market", "Buy something at the night market.", 37.8),
    t(23, "silver", "Master Builder", "Fully upgrade the workshop.", 14.6),
    t(24, "silver", "Every Lantern", "Light all 60 lanterns.", 8.9),
    t(25, "silver", "Best Friends", "Max friendship with any villager.", 20.3, true),
    t(26, "silver", "Halfway Home", "Finish Chapter 4.", 38.1, true),
    t(27, "silver", "Deep Diver", "Reach the bottom of the lake.", 11.2),
    t(28, "silver", "Festival Champion", "Win all festival games.", 5.4),
    t(29, "gold", "The Hollow Remembers", "Finish the story.", 29.6),
    t(30, "gold", "Untouched", "Finish the story without fainting.", 3.1),
    t(31, "gold", "Completionist", "Fill the whole journal.", 2.6),
  ],
  DEMO00002_00: [
    t(0, "platinum", "Top Courier", "Unlock every other trophy.", 1.4),
    t(1, "bronze", "Signed, Sealed", "Deliver your first package.", 95.0, true),
    t(2, "bronze", "Rooftop Runner", "Run across 10 rooftops in a row.", 63.1, true),
    t(3, "bronze", "Express", "Make a delivery in under 60 seconds.", 41.7),
    t(4, "bronze", "Fragile!", "Deliver a vase without damage.", 35.2),
    t(5, "bronze", "Glider", "Glide for 30 seconds.", 48.8),
    t(6, "bronze", "Night Shift", "Complete 5 night deliveries.", 29.9),
    t(7, "bronze", "Big Spender", "Buy every outfit.", 7.5),
    t(8, "bronze", "Tour Guide", "Visit every district.", 26.4),
    t(9, "bronze", "Union Card", "Join the couriers' union.", 57.3),
    t(10, "bronze", "Overtime", "Play for 10 hours.", 22.0),
    t(11, "silver", "Five Stars", "Earn 5 stars on 20 deliveries.", 12.6),
    t(12, "silver", "No Shortcuts", "Finish a district without gliding.", 9.1),
    t(13, "silver", "Ending", "Finish the story.", 18.7),
    t(14, "gold", "Perfect Record", "5 stars on every delivery.", 1.9),
  ],
};

// Give the sample's earned trophies dates, so pace, the diary and the year in review have something to show.
Object.values(DEMO_TROPHIES).forEach((list, g) => list.forEach((t, i) => {
  if (t.earned) t.earnedDateTime = new Date(Date.UTC(2026, 2 + g * 4, 2 + i * 3, 19 + (i % 3), 10 * (i % 5))).toISOString();
}));

// Sample playtime, shaped like /api/playtime.
export const DEMO_PLAYTIME = [
  { name: "Lantern Hollow", platform: "PS5", minutes: 1735, plays: 31, first: "2026-03-01T18:02:00Z", last: "2026-05-19T21:40:00Z" },
  { name: "Skyline Couriers", platform: "PS4", minutes: 312, plays: 6, first: "2026-07-02T19:00:00Z", last: "2026-07-09T20:30:00Z" },
];

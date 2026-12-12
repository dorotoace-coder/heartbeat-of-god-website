import { isSunday, getHours, nextSunday, setHours, setMinutes } from 'date-fns';

export type PulseState = {
  isLive: boolean;
  activeEvent: string | null;
  nextEventDate: string;
  nextEventName: string;
  /** Only from the pulse record in the database; null when there is none. Never invented. */
  sermonOfTheDay: {
    title: string;
    preacher: string;
    imageUrl: string;
  } | null;
};

export function getAutonomousPulse(): PulseState {
  const now = new Date();
  
  // 1. Autonomous Live Status calculation (Sundays 9AM - 1PM)
  const isSundayToday = isSunday(now);
  const currentHour = getHours(now);
  const isLive = isSundayToday && currentHour >= 9 && currentHour < 13;
  
  // 2. Next Event Calculation
  let nextEventDateObj;
  let activeEvent = null;
  
  if (isLive) {
    activeEvent = "Sunday Celebration Service";
    nextEventDateObj = setMinutes(setHours(nextSunday(now), 9), 0);
  } else {
    // If it's Sunday before 9am, it's today at 9am. Otherwise, next Sunday.
    if (isSundayToday && currentHour < 9) {
      nextEventDateObj = setMinutes(setHours(now, 9), 0);
    } else {
      nextEventDateObj = setMinutes(setHours(nextSunday(now), 9), 0);
    }
  }

  return {
    isLive,
    activeEvent,
    nextEventDate: nextEventDateObj.toISOString(),
    nextEventName: "Sunday Celebration Service",
    // No usage or giving figures here: there is no real source for them.
    sermonOfTheDay: null,
  };
}

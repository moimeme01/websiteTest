import Sidebar from "@/components/Sidebar";
import TimerProvider from "@/components/TimerProvider";
import SocialProvider from "@/components/SocialProvider";
import VoiceProvider from "@/components/VoiceProvider";
import JourneyProvider from "@/components/JourneyProvider";
import WidgetProvider from "@/components/TimerWidget";
import SessionGuard from "@/components/SessionGuard";
import EndSessionDialog from "@/components/EndSessionDialog";
import AfterStudy from "@/components/AfterStudy";
import BreakAlert from "@/components/BreakAlert";
import WhatsNew from "@/components/WhatsNew";
import FriendVisits from "@/components/FriendVisits";
import FriendInvites from "@/components/FriendInvites";
import FriendStarted from "@/components/FriendStarted";
import Tour from "@/components/Tour";
import NewPassword from "@/components/NewPassword";
import pkg from "@/package.json";
import { requireUser } from "@/lib/auth";
import { finishedSessions, getSettings, journeyOf, listActivities, listCourses, planeClasses } from "@/lib/data";
import { weekStart } from "@/lib/time";

/** Shell of every page that needs an account: side menu, timer, dialogs. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const settings = getSettings(user.id);
  const finished = finishedSessions(user.id);
  const courses = listCourses(user.id, false).map((c) => ({ id: c.id, name: c.name, color: c.color }));
  const activities = listActivities(user.id).map((a) => ({ id: a.id, name: a.name }));
  const wk = weekStart(new Date());
  const weekMs = finished.filter((s) => new Date(s.start_at) >= wk).reduce((a, s) => a + s.duration_ms, 0);
  const steps = planeClasses(settings).map((c) => ({ name: c.name, minHours: c.minHours }));

  return (
    <TimerProvider user={user.username} options={{ courses, activities }}>
      <SocialProvider>
        <VoiceProvider user={user.username} send={settings.voiceSend} hear={settings.voiceHear}>
        <JourneyProvider plan={journeyOf(settings)}>
        <WidgetProvider on={settings.widget}>
        <div className="shell">
          <Sidebar name={user.name} admin={user.role === "admin"} />
          <main className="main">{children}</main>
        </div>
        {user.must_change ? (
          <NewPassword />
        ) : (
          <>
            <WhatsNew key={user.id} user={user.username} version={pkg.version} seen={settings.seenVersion ?? ""} fresh={finished.length === 0} />
            <Tour key={`tour-${user.id}`} user={user.username} seen={settings.tourSeen} fresh={finished.length === 0} />
          </>
        )}
        <EndSessionDialog courses={courses} activities={activities} weekMs={weekMs} weekStartIso={wk.toISOString()} planeSteps={steps} />
        <AfterStudy />
        <BreakAlert />
        <div className="started-spot">
          <FriendInvites user={user.username} />
          <FriendVisits user={user.username} />
          <FriendStarted user={user.username} />
        </div>
        <SessionGuard username={user.username} name={user.name} />
        </WidgetProvider>
        </JourneyProvider>
        </VoiceProvider>
      </SocialProvider>
    </TimerProvider>
  );
}

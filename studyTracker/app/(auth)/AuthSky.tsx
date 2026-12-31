import PlaneThumb from "@/components/PlaneThumb";

const FLEET = ["cub", "a380", "m-eagle"];

/** The sky behind the forms of people who are not logged in. */
export default function AuthSky() {
  return (
    <div className="auth-sky" aria-hidden="true">
      <span className="cloud c1" />
      <span className="cloud c2" />
      <span className="cloud c3" />
      {FLEET.map((m, i) => (
        <div key={m} className={`auth-plane p${i + 1}`}>
          <PlaneThumb model={m} seed={`auth${i}`} alt="" />
        </div>
      ))}
    </div>
  );
}

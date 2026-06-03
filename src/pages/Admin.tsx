import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { getCurrentPlayer } from "@/lib/currentPlayer";

// Standalone admin page is deprecated. Super-admin tools are now embedded
// in the profile page of the user with handle="disvolo". This route just
// redirects to that profile (or home).
export default function Admin() {
  const navigate = useNavigate();
  useEffect(() => {
    const me = getCurrentPlayer();
    if (me?.handle?.toLowerCase() === "disvolo") {
      navigate(`/p/${me.handle}`, { replace: true });
    } else {
      navigate("/", { replace: true });
    }
  }, [navigate]);
  return null;
}

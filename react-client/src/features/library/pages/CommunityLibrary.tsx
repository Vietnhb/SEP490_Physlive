import { ResourceDiscovery } from "../components/ResourceDiscovery";
import { useCommunityLibrary } from "../hooks/useCommunityLibrary";
import PageContainer from "../../../shared/layout/PageContainer";
import styles from "./CommunityLibrary.module.css";
import "../../assignments/styles/assignment-flow.css";
import { useSessionStore } from "../../../shared/auth/sessionStore";
import { canTeach } from "../../../shared/auth/permissions";


export default function CommunityLibrary() {
  const library = useCommunityLibrary();
  const user = useSessionStore(state => state.user);
  return (
    <PageContainer className={`community-library-page ${styles.page}`}>
      <ResourceDiscovery
        headingLevel="h1"
        {...library}
        allowSchoolScope={Boolean(user)}
        canClone={canTeach(user)}
        onRetry={() => void library.load()}
        vectors={{
          grid: true,
          trajectory: true,
          velocity: true,
          acceleration: false,
        }}
        onOpen={(item) => void library.open(item)}
        onClose={library.close}
        onTogglePlaying={library.togglePlaying}
        onReset={library.reset}
        onFrameChange={library.seek}
        onTimeChange={library.updateTime}
        onPlaybackEnd={library.stop}
      />
    </PageContainer>
  );
}

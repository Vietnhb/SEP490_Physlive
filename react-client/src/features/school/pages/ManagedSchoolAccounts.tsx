import { useEffect } from "react";
import { useParams } from "react-router-dom";
import { useResource } from "../../../shared/hooks/operationsData";
import { usePageBreadcrumb } from "../../../shared/layout/PageBreadcrumbContext";
import { ShimmerText } from "../../../shared/ui/Shimmer";
import { UsersView } from "../../account/components/UsersView";
import type { ManagedSchool } from "../api/schoolApi";

/** The accounts of the school a manager opened from the school list. */
export default function ManagedSchoolAccounts() {
  const { schoolId = "" } = useParams();
  const schools = useResource<ManagedSchool[]>("/admin/schools");
  const setBreadcrumb = usePageBreadcrumb();
  const name = schools.data?.find(school => school.id === schoolId)?.name;
  useEffect(() => { setBreadcrumb(name); return () => setBreadcrumb(); }, [name, setBreadcrumb]);
  return <UsersView key={schoolId} schoolId={schoolId} schoolName={name ?? (schools.loading ? <ShimmerText width="9em" /> : "Tài khoản nhà trường")} />;
}

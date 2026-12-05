import type { User } from "../../../shared/auth/types";
import { isAccountSuspended, userHome } from "../../../shared/auth/permissions";

/** A new password comes first, unless the account is suspended (then only its home, the support page, is open). */
export const landingPath = (user: User) => (!isAccountSuspended(user) && user.mustChangePassword ? "/change-password" : userHome(user));

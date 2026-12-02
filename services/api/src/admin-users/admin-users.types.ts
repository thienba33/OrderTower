// SPDX-License-Identifier: Apache-2.0

export interface KeycloakUserSummary {
  id: string;
  username: string;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
  enabled: boolean;
  createdTimestamp: number | null;
}

export interface KeycloakUserRoles {
  realm: string[];
  clients: Record<string, string[]>;
}

export interface AssignRoleInput {
  clientId?: string;
  role: string;
}

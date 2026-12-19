// Generated from api/openapi.yaml by `make frontend-api`. Do not edit.

export interface paths {
  "/healthz": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Liveness probe (process is up) */
    get: operations["liveness"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/readyz": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Readiness probe (Postgres and Redis reachable) */
    get: operations["readiness"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/metrics": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Prometheus metrics */
    get: operations["metrics"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/me": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** The authenticated user */
    get: operations["getMe"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/me/sign-in": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * How the caller signs in
     * @description The caller's sign-in methods, the providers the installation offers,
     *     two-factor, and whether changes that need a recent sign-in (within
     *     10 minutes: linking, unlinking, turning two-factor off) can be made now.
     */
    get: operations["getSignIn"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/me/sign-in/link/{method}": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        method: "google" | "github" | "oidc";
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Start linking a provider account
     * @description Starts the provider's sign-in for adding its account to the caller's
     *     and sets a short-lived cookie binding it to this browser; the
     *     browser then goes to `redirect_url`. The provider sends it back to
     *     the control plane's callback, which links the account and returns to
     *     `/account?linked=<method>`, or shows why it could not (that provider
     *     account already belongs to another Nook account, or its email address
     *     is not verified). Needs a recent sign-in (`403 recent_sign_in_required`);
     *     `404` for a method the installation does not offer, `503
     *     provider_unavailable` when the provider cannot be reached.
     */
    post: operations["startLink"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/me/sign-in/methods/{method_id}": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        method_id: string;
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    /**
     * Remove a linked provider account
     * @description Needs a recent sign-in (`403 recent_sign_in_required`). The last way
     *     to sign in cannot be removed (`409 last_sign_in_method`).
     */
    delete: operations["unlinkSignInMethod"];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/me/password": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    /**
     * Change the password
     * @description Needs the current password (`400 wrong_password`; repeated wrong
     *     ones are slowed down with `429`). Ends every other session and
     *     emails a notice.
     */
    put: operations["changePassword"];
    /**
     * Add a password to an account that signs in with providers
     * @description The password is for the account's email address. Needs a recent
     *     sign-in (`403 recent_sign_in_required`). Weak passwords give
     *     `400 weak_password`; an account with a password gives
     *     `409 password_exists`; `409 password_disabled` when the installation
     *     does not use passwords.
     */
    post: operations["addPassword"];
    /**
     * Remove the password
     * @description Two-factor goes with it. Needs a recent sign-in; refused for the last
     *     way to sign in (`409 last_sign_in_method`).
     */
    delete: operations["removePassword"];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/me/two-factor/setup": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Start setting up two-factor
     * @description A new authenticator secret for the account's password sign-ins: its
     *     key to type in, its otpauth:// address and the rows of its QR code.
     *     It works once confirmed with a code (`/enable`).
     */
    post: operations["beginTwoFactor"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/me/two-factor/enable": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Turn two-factor on
     * @description Confirms the secret from `/setup` with a current code (`400
     *     wrong_code`) and returns the 10 recovery codes, shown only now.
     */
    post: operations["enableTwoFactor"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/me/two-factor": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    /**
     * Turn two-factor off
     * @description Needs a recent sign-in. Refused while the installation requires
     *     two-factor for password accounts (`409 two_factor_required`).
     */
    delete: operations["disableTwoFactor"];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/me/two-factor/recovery-codes": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Replace the recovery codes
     * @description The old codes stop working. Needs a recent sign-in.
     */
    post: operations["renewRecoveryCodes"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/server": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** The installation's version */
    get: operations["getServer"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/auth/logout": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Revoke the credential used for this request
     * @description With a session cookie, ends the browser session and clears the cookie.
     *     With an API token, revokes that token (`nook logout` uses this).
     */
    post: operations["logout"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/auth/device": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Start a CLI login (OAuth 2.0 Device Authorization Grant, RFC 8628) */
    post: operations["startDeviceAuthorization"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/auth/device/token": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Poll for the API token of an approved CLI login
     * @description Returns the token exactly once, after the user approved the request.
     *     Until then, `400` with one of the RFC 8628 codes:
     *     `authorization_pending` (keep polling), `slow_down` (add 5 s to the
     *     interval), `access_denied`, `expired_token`; `invalid_grant` for
     *     unknown or already redeemed codes.
     */
    post: operations["pollDeviceToken"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/workspaces": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Workspaces you belong to, ordered by slug */
    get: operations["listWorkspaces"];
    put?: never;
    /**
     * Create a workspace (you become its owner)
     * @description Answers 409 `too_many_workspaces` when you already own as many team
     *     workspaces as NOOK_QUOTA_MAX_OWNED_WORKSPACES allows.
     */
    post: operations["createWorkspace"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/workspaces/{slug}": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
      };
      cookie?: never;
    };
    /** One workspace (members only) */
    get: operations["getWorkspace"];
    put?: never;
    post?: never;
    /**
     * Delete a workspace (owners only)
     * @description A personal workspace cannot be deleted while it is its owner's only
     *     workspace (`409 last_workspace`).
     */
    delete: operations["deleteWorkspace"];
    options?: never;
    head?: never;
    /** Rename a workspace (admins and owners) */
    patch: operations["updateWorkspace"];
    trace?: never;
  };
  "/api/v1/workspaces/{slug}/members": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
      };
      cookie?: never;
    };
    /** Members of a workspace, ordered by email */
    get: operations["listMembers"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/workspaces/{slug}/members/{user_id}": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        user_id: string;
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    /** Remove a member (or leave, with your own ID) */
    delete: operations["removeMember"];
    options?: never;
    head?: never;
    /**
     * Change a member's role
     * @description Admins and owners manage members and admins; only owners grant or
     *     remove the owner role; the last owner cannot be demoted
     *     (`409 last_owner`).
     */
    patch: operations["updateMember"];
    trace?: never;
  };
  "/api/v1/workspaces/{slug}/invitations": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
      };
      cookie?: never;
    };
    /** Open invitations (admins and owners) */
    get: operations["listInvitations"];
    put?: never;
    /**
     * Invite an email address (admins and owners; owner role needs an owner)
     * @description Nook sends no email: the person is admitted to the workspace the next
     *     time they sign in with this address. A workspace holds at most 200
     *     open invitations (409 `too_many_invitations`).
     */
    post: operations["createInvitation"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/workspaces/{slug}/invitations/{invitation_id}": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        invitation_id: string;
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    /** Revoke an open invitation */
    delete: operations["revokeInvitation"];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/tokens": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Your API tokens, newest first (metadata only) */
    get: operations["listTokens"];
    put?: never;
    /** Create an API token for scripts and CI */
    post: operations["createToken"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/tokens/{token_id}": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        token_id: string;
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    /** Revoke one of your tokens */
    delete: operations["revokeToken"];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/admin/users": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * Every user of the installation, ordered by email
     * @description Instance administrators only.
     */
    get: operations["listUsers"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/admin/settings": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** The installation's sign-in settings */
    get: operations["getSettings"];
    /**
     * Change the sign-in settings
     * @description `open_signup` lets anyone with a verified email create an account
     *     (otherwise only invited people, allowed domains and bootstrap admins
     *     can). `require_two_factor` makes password accounts set up two-factor
     *     at their next sign-in. Audited as `settings.update`.
     */
    put: operations["updateSettings"];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/admin/users/{user_id}": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        user_id: string;
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    /**
     * Disable or re-enable a user
     * @description Disabling revokes all of the user's sessions and API tokens at once.
     *     Re-enabling does not restore them; the user signs in again.
     *     Administrators cannot disable themselves (`409 cannot_disable_self`)
     *     or the last instance administrator (`409 last_instance_admin`).
     */
    patch: operations["updateUser"];
    trace?: never;
  };
  "/api/v1/nodes": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Worker nodes, ordered by name (removed nodes are not listed) */
    get: operations["listNodes"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/nodes/{node}/labels": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The node's name or ID. */
        node: components["parameters"]["NodeRef"];
      };
      cookie?: never;
    };
    get?: never;
    /**
     * Replace a node's labels
     * @description Labels steer placement; `nook.database=true` prefers the node for the app database server.
     */
    put: operations["setNodeLabels"];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/admin/database": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * The app database server and its generations
     * @description Archiving state (last archived WAL, failures), base backups, sizes,
     *     connections, and every generation of the server (each failover
     *     restores a new one; replaced ones are fenced and keep their volume
     *     until removed).
     */
    get: operations["getDatabaseServerStatus"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/admin/database/failover": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Move the app database server to another node (planned)
     * @description Shuts the server down cleanly, archives the WAL not yet archived,
     *     restores it on the target node from the backups (losing nothing)
     *     and re-points the apps. Apps cannot reach their databases meanwhile.
     *     Refused (409, `database_no_backup`) until the first base backup
     *     has finished.
     */
    post: operations["failOverDatabaseServer"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/admin/database/servers/{server}": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        server: string;
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    /** Remove a replaced server's container and volume */
    delete: operations["removeDatabaseServer"];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/nodes/{node}": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The node's name or ID. */
        node: components["parameters"]["NodeRef"];
      };
      cookie?: never;
    };
    /** A node with its latest heartbeat and its 20 most recent state changes */
    get: operations["getNode"];
    put?: never;
    post?: never;
    /**
     * Remove a node
     * @description Revokes all of the node's certificates and ends its agent's stream;
     *     the agent's next connection is rejected. The name becomes free for a
     *     new node. A node that is already removed returns `404`.
     */
    delete: operations["removeNode"];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/nodes/{node}/inspect": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The node's name or ID. */
        node: components["parameters"]["NodeRef"];
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Ask the node's agent for live Docker information
     * @description Sends a command to the agent over its stream (through whichever
     *     control-plane instance it is connected to) and waits for exactly one
     *     answer. `503 node_not_connected`: no agent stream; `503
     *     agent_disconnected`: the stream ended before the answer; `503
     *     docker_unavailable`: the agent cannot reach Docker; `504
     *     command_timeout`: no answer in time.
     */
    post: operations["inspectNode"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/nodes/{node}/drain": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The node's name or ID. */
        node: components["parameters"]["NodeRef"];
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Mark a node as draining (no new work is placed on it) */
    post: operations["drainNode"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/nodes/{node}/undrain": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The node's name or ID. */
        node: components["parameters"]["NodeRef"];
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Return a draining node to service */
    post: operations["undrainNode"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/join-tokens": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * Join tokens, newest first (metadata only)
     * @description Usable tokens, plus those that expired or were revoked in the last day.
     */
    get: operations["listJoinTokens"];
    put?: never;
    /** Create a join token for adding worker nodes */
    post: operations["createJoinToken"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/join-tokens/{token_id}": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        token_id: string;
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    /** Revoke a join token */
    delete: operations["revokeJoinToken"];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/workspaces/{slug}/databases": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
      };
      cookie?: never;
    };
    /**
     * The databases of the workspace's apps (any member)
     * @description Each with its size, connections and the server's archiving and backups.
     */
    get: operations["listWorkspaceDatabases"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/workspaces/{slug}/audit": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
      };
      cookie?: never;
    };
    /**
     * The workspace's audit log, newest first (admins and owners)
     * @description Read-only. Every security-relevant change to the workspace and its
     *     apps, written in the same transaction as the change. A non-member
     *     gets 404; a member who is not an admin or owner gets 403. Entries
     *     carry no IP address, and details about other workspaces are left out.
     */
    get: operations["listWorkspaceAuditLog"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/workspaces/{slug}/usage": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
      };
      cookie?: never;
    };
    /**
     * What the workspace uses against its quota (any member)
     * @description Apps, memory reserved by running instances, databases and builds in progress, with the effective quota.
     */
    get: operations["getWorkspaceUsage"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/workspaces/{slug}/apps": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
      };
      cookie?: never;
    };
    /** The workspace's apps, ordered by slug */
    get: operations["listApps"];
    put?: never;
    /**
     * Create an app (any member)
     * @description Omitted settings take the defaults (port 8080, health check `/`,
     *     256 MB, 500 millicores). Memory and CPU are bounded by the
     *     installation's maxima. The workspace's app quota applies
     *     (`409 quota_exceeded`).
     */
    post: operations["createApp"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/workspaces/{slug}/apps/{app}": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
      };
      cookie?: never;
    };
    /** An app with what runs it */
    get: operations["getApp"];
    put?: never;
    post?: never;
    /**
     * Delete an app (workspace admins and owners)
     * @description Waiting deployments are cancelled and a running build is stopped.
     *     The app's images, source archives and build logs are purged in the
     *     background; its slug is free at once.
     */
    delete: operations["deleteApp"];
    options?: never;
    head?: never;
    /**
     * Change an app's settings (any member)
     * @description Omitted fields stay as they are. The settings apply to the next
     *     instance started (the next deployment, a rollback or a restart).
     */
    patch: operations["updateApp"];
    trace?: never;
  };
  "/api/v1/workspaces/{slug}/apps/{app}/stop": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Stop the app (any member)
     * @description Sets the desired state to stopped: the instance is stopped and new
     *     deployments wait (status `built`) until the app is started again.
     */
    post: operations["stopApp"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/workspaces/{slug}/apps/{app}/start": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Start the app (any member)
     * @description Sets the desired state to running: the newest deployment waiting to
     *     be released is rolled out, otherwise the live deployment gets a new
     *     instance (also after a crash loop).
     */
    post: operations["startApp"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/workspaces/{slug}/apps/{app}/wake": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Wake a sleeping app (any member)
     * @description Idle apps sleep after their `sleep_after` without requests; the next
     *     request through the gateway wakes them, and so does this call. One
     *     wake happens however many requests or calls arrive at once. The
     *     instance resumes on its previous node when that node has room
     *     (container and image still there), otherwise it is placed anew.
     */
    post: operations["wakeApp"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/workspaces/{slug}/apps/{app}/database": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
      };
      cookie?: never;
    };
    /** Show the app's database (any member) */
    get: operations["getDatabase"];
    put?: never;
    /**
     * Create a database for the app (admins and owners)
     * @description Creates a database and a role of its own for the app on the app
     *     database server (starting the server if this is the first one).
     *     No other app's role may connect to it. Once it exists, the app gets
     *     DATABASE_URL (a secret variable, sslmode=require) and is redeployed
     *     without a rebuild. Poll the database until `state` is `ready`.
     *     Refused when the workspace's database quota is used up or the
     *     server's disk is nearly full.
     */
    post: operations["createDatabase"];
    /**
     * Delete the app's database (admins and owners)
     * @description Drops the database and its role and removes DATABASE_URL (the app is
     *     redeployed). Its backups age out with the retention period.
     */
    delete: operations["deleteDatabase"];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/workspaces/{slug}/apps/{app}/database/rotate-password": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Give the app's role a new password (admins and owners)
     * @description The old password stops working at once; the app is redeployed with the new DATABASE_URL.
     */
    post: operations["rotateDatabasePassword"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/workspaces/{slug}/apps/{app}/database/dumps": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Export the app's database as SQL (admins and owners)
     * @description Runs pg_dump (plain SQL, without owners or privileges) on the
     *     server's node. Poll the dump; once `ready` it carries a download URL
     *     valid for a few minutes. Dumps are deleted after an hour.
     */
    post: operations["createDatabaseDump"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/workspaces/{slug}/apps/{app}/database/dumps/{dump}": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
        dump: string;
      };
      cookie?: never;
    };
    /** Show a dump (admins and owners) */
    get: operations["getDatabaseDump"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/workspaces/{slug}/apps/{app}/rollback": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Release an earlier deployment again (any member)
     * @description Creates a deployment of kind `rollback` with the image and the
     *     environment snapshot of deployment `to` (default: the newest earlier
     *     deployment that was live) and rolls it out like any release. The
     *     replaced deployment ends as `rolled_back`. Conflicts:
     *     `no_rollback_target`, `not_built`, `image_deleted`, `already_live`.
     */
    post: operations["rollback"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/workspaces/{slug}/apps/{app}/logs": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
      };
      cookie?: never;
    };
    /**
     * The app's runtime output (Server-Sent Events)
     * @description Streams the output of the app's newest instance from the node that
     *     runs it, wherever the node's agent is connected: `line` events
     *     (`{"time", "stream", "text"}`, stream `stdout` or `stderr`) and a
     *     final `end` (`{"reason"}`). Without `follow` the stream ends with
     *     the retained output. Requests are rate-limited per user, and each is
     *     limited in size and duration by the installation.
     */
    get: operations["getAppLogs"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/workspaces/{slug}/apps/{app}/env": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
      };
      cookie?: never;
    };
    /** The app's environment variables (secret values are never returned) */
    get: operations["listEnv"];
    /**
     * Set environment variables
     * @description Members may set plain variables; setting a secret (`secret: true`) or
     *     overwriting one needs a workspace admin or owner. Names follow POSIX
     *     (`[A-Za-z_][A-Za-z0-9_]*`, at most 128 characters); `PORT`,
     *     `NOOK_APP`, `NOOK_DEPLOYMENT` and every `NOOK_` name are reserved.
     *     Values are at most 32 KiB; an app has at most 200 variables of
     *     256 KiB in total. Values are encrypted at rest. If the app is live,
     *     a deployment of kind `config` (same image, new environment, no
     *     rebuild) is created and rolled out.
     */
    put: operations["setEnv"];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/workspaces/{slug}/apps/{app}/env/{key}": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
        key: string;
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    /** Remove an environment variable (secrets need an admin or owner) */
    delete: operations["unsetEnv"];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/workspaces/{slug}/apps/{app}/access": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
      };
      cookie?: never;
    };
    /** Who may open the app through the gateway (members) */
    get: operations["getAccess"];
    /**
     * Set the access mode (admins and owners)
     * @description `workspace` (default): every member of the workspace. `restricted`:
     *     admins, owners and the granted emails. `public`: anyone, without
     *     signing in; refused with 403 unless the instance sets
     *     `NOOK_ALLOW_PUBLIC_APPS=true`. Grants also apply in `workspace`
     *     mode, so outsiders can be let in. Audit-logged as `access.set_mode`.
     *     Gateways apply the change within their access cache (30 s by default).
     */
    put: operations["setAccess"];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/workspaces/{slug}/apps/{app}/access/grants": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Grant access to emails (admins and owners)
     * @description Emails need no Nook account: visitors sign in with the identity
     *     provider and are matched by verified email (case-insensitive). At
     *     most 50 emails per request and 1000 per app. Granting an email
     *     twice is not an error. Audit-logged as `access.grant`.
     */
    post: operations["grantAccess"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/workspaces/{slug}/apps/{app}/access/grants/{email}": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
        email: string;
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    /**
     * Revoke an email's access (admins and owners)
     * @description Audit-logged as `access.revoke`. 404 when the email has no grant.
     */
    delete: operations["revokeAccess"];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/workspaces/{slug}/apps/{app}/deployments": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
      };
      cookie?: never;
    };
    /** An app's deployments, newest first */
    get: operations["listDeployments"];
    put?: never;
    /**
     * Start a deploy and get the upload URL for its source archive
     * @description Announce the size and SHA-256 of the gzip-compressed tar archive of
     *     the project. The response's presigned URL accepts exactly that
     *     content (the storage service verifies length and checksum) for a
     *     short time; upload it there directly with the given method and
     *     headers, then call `upload-complete`. The URL is a credential.
     */
    post: operations["createDeployment"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/workspaces/{slug}/apps/{app}/deployments/{number}": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
        number: components["parameters"]["DeploymentNumber"];
      };
      cookie?: never;
    };
    /** A deployment with its build attempts */
    get: operations["getDeployment"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/workspaces/{slug}/apps/{app}/deployments/{number}/upload-complete": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
        number: components["parameters"]["DeploymentNumber"];
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Confirm the upload and queue the build
     * @description The control plane checks that the archive is in storage with exactly
     *     the announced size and SHA-256 before queueing (`409 upload_missing`,
     *     `409 upload_mismatch`). Queueing cancels older queued deployments of
     *     the same app; if a newer one is already queued, this one is
     *     cancelled instead.
     */
    post: operations["confirmUpload"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/workspaces/{slug}/apps/{app}/deployments/{number}/cancel": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
        number: components["parameters"]["DeploymentNumber"];
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Cancel a waiting or building deployment
     * @description A deployment that has not started building is cancelled at once. A
     *     running build is stopped on its node; the deployment reports
     *     `cancel_requested` until it ends as `cancelled`. Finished
     *     deployments answer `409 already_finished`.
     */
    post: operations["cancelDeployment"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/workspaces/{slug}/apps/{app}/deployments/{number}/build-log": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
        number: components["parameters"]["DeploymentNumber"];
      };
      cookie?: never;
    };
    /**
     * A deployment's build log, complete or live
     * @description Without `follow`, the whole log as text. With `follow=1`, a stream
     *     of Server-Sent Events: `line` (`{"text": ...}`) for each line of
     *     output, `status` (`{"status": ...}`) when the deployment's status
     *     changes, and a final `end` carrying the Deployment. Followers on any
     *     control-plane instance receive the output of builds whose agent is
     *     connected to any other instance. Comment lines keep idle
     *     connections open.
     */
    get: operations["getBuildLog"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/admin/overview": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * The installation at a glance (instance admins)
     * @description Nodes by state, apps by what they are doing, memory reserved and
     *     released by sleeping apps, the app database server's state, and the
     *     latest node state changes and app relocations (failover, drain).
     */
    get: operations["getAdminOverview"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/admin/audit": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * The installation's audit log, newest first (instance admins)
     * @description Read-only. Every workspace's entries and the installation-wide ones
     *     (sign-ins, nodes, settings), with the address each action came from.
     */
    get: operations["listAuditLog"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/admin/workspaces": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Every workspace with its quota and usage (instance admins) */
    get: operations["listWorkspaceUsage"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/admin/workspaces/{slug}/quota": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
      };
      cookie?: never;
    };
    /** A workspace's quota (instance administrators) */
    get: operations["getQuota"];
    /** Override a workspace's quota (instance administrators) */
    put: operations["setQuota"];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/admin/workspaces/{slug}/apps/{app}/run-as-root": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
      };
      cookie?: never;
    };
    get?: never;
    /**
     * Let an app's image run as root, or stop letting it (instance administrators)
     * @description Releases of images whose default user is root (no USER, root or UID
     *     0) fail unless this is allowed for the app. Audited as
     *     `app.allow_root`; the app shows `run_as_root_allowed`. Takes effect
     *     at the app's next release.
     */
    put: operations["setRunAsRoot"];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/registry/gc-window/open": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Open a registry maintenance window (registry GC job only)
     * @description Authenticated with `Authorization: Bearer <NOOK_REGISTRY_GC_SECRET>`.
     *     Granted once no build is running (waits up to a minute); while it is
     *     open no build starts, so garbage collection cannot race a push.
     */
    post: operations["openGCWindow"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/v1/registry/gc-window/close": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Close the registry maintenance window (registry GC job only) */
    post: operations["closeGCWindow"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/internal/v1/routes": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Every app's route (gateways only) */
    get: operations["listRoutes"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/internal/v1/routes/{app_id}": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        app_id: string;
      };
      cookie?: never;
    };
    /** One app's route, after a route event (gateways only) */
    get: operations["getRoute"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/internal/v1/apps/{app_id}/wake": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        app_id: string;
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Wake a sleeping app for a held request (gateways only)
     * @description Idempotent; exactly one wake happens across all gateways (a compare-and-set).
     */
    post: operations["wakeAppForGateway"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/internal/v1/tls/hosts/{host}": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        host: string;
      };
      cookie?: never;
    };
    /** Whether a certificate may be obtained for a host (on-demand TLS "ask" check) */
    get: operations["knownHost"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/internal/v1/visitor/exchange": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Redeem a sign-in code for an app-host session (gateways only)
     * @description Codes are single-use, expire after a minute and are bound to the
     *     app host they were issued for.
     */
    post: operations["exchangeVisitorCode"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/internal/v1/visitor/check": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Validate a visitor session and decide access to its host (gateways only) */
    post: operations["checkVisitorSession"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/internal/v1/visitor/sign-out": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Revoke an app-host session (gateways only) */
    post: operations["signOutVisitor"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/internal/v1/certificates/{name}": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        name: string;
      };
      cookie?: never;
    };
    /** A stored ACME certificate or account key (gateways only) */
    get: operations["getCertificate"];
    /** Store an ACME certificate or account key, sealed with the secrets keyring (gateways only) */
    put: operations["putCertificate"];
    post?: never;
    /** Remove a stored certificate (gateways only) */
    delete: operations["deleteCertificate"];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
}
export type webhooks = Record<string, never>;
export interface components {
  schemas: {
    Error: {
      error: {
        code: string;
        message: string;
        request_id?: string;
      };
    };
    Page: {
      items: unknown[];
      next_cursor: string | null;
    };
    Slug: string;
    /** @enum {string} */
    Role: "owner" | "admin" | "member";
    Readiness: {
      /** @enum {string} */
      status: "ready" | "not_ready";
      checks: {
        [key: string]: "ok" | "unavailable";
      };
      failing?: string[];
    };
    User: {
      /** Format: uuid */
      id: string;
      /** Format: email */
      email: string;
      name: string;
      avatar_url: string;
      is_instance_admin: boolean;
      /** Format: date-time */
      created_at: string;
      /** Format: date-time */
      last_login_at: string | null;
    };
    ServerInfo: {
      /** @description The control plane's version (`git describe` output). */
      version: string;
      /** @description The git commit it was built from, or `unknown`. */
      commit: string;
      /** @description True when `version` is a release tag (v1.2.3, v1.2.3-rc.1), false for development builds. */
      release: boolean;
    };
    Me: {
      user: components["schemas"]["User"];
      /** @enum {string} */
      auth_method: "session" | "token";
      /** @description Present for session authentication; send as X-CSRF-Token. */
      csrf_token?: string;
      /** @description How the session signed in (password, google, github, oidc); empty for an API token. */
      sign_in_method: string;
      /** @description The session may only set up two-factor (the installation requires it and the account has none). */
      two_factor_setup_required: boolean;
    };
    SignInMethod: {
      /** @description The linked provider account's ID; empty for the password. */
      id: string;
      /** @enum {string} */
      method: "password" | "google" | "github" | "oidc";
      email: string;
      /** Format: date-time */
      linked_at: string;
      /** Format: date-time */
      last_used_at: string | null;
    };
    SignIn: {
      methods: components["schemas"]["SignInMethod"][];
      /** @description The providers the installation offers, to link. */
      providers: {
        /** @enum {string} */
        method: "google" | "github" | "oidc";
        label: string;
      }[];
      passwords_enabled: boolean;
      two_factor: {
        enabled: boolean;
        /**
         * Format: int64
         * @description Unused recovery codes.
         */
        recovery_codes: number;
        /** @description The installation requires two-factor for password accounts. */
        required: boolean;
      };
      recent_sign_in: boolean;
      /** Format: date-time */
      recent_until: string;
    };
    TwoFactorSetup: {
      /** @description The secret to type into an authenticator (base32). */
      key: string;
      /** @description The otpauth:// address. */
      uri: string;
      /** @description The QR code's rows of modules, "1" dark and "0" light. */
      qr: string[];
    };
    RecoveryCodes: {
      recovery_codes: string[];
    };
    Settings: {
      open_signup: boolean;
      require_two_factor: boolean;
    };
    SignInSettings: components["schemas"]["Settings"] & {
      /** @description The sign-in methods the installation offers (NOOK_AUTH_METHODS; set in the server's configuration, not here). */
      methods: {
        /** @enum {string} */
        method: "password" | "google" | "github" | "oidc";
        label: string;
      }[];
    };
    Workspace: {
      /** Format: uuid */
      id: string;
      name: string;
      slug: components["schemas"]["Slug"];
      personal: boolean;
      role: components["schemas"]["Role"];
      /** Format: date-time */
      created_at: string;
    };
    Member: {
      user: {
        /** Format: uuid */
        id: string;
        /** Format: email */
        email: string;
        name: string;
        avatar_url: string;
      };
      role: components["schemas"]["Role"];
      /** Format: date-time */
      joined_at: string;
    };
    AuditEntry: {
      /** Format: uuid */
      id: string;
      /** Format: date-time */
      created_at: string;
      /** @description The workspace's slug; null for installation-wide actions and deleted workspaces. */
      workspace: string | null;
      /** @description Who acted; null when Nook acted itself (an eviction, a cleanup). */
      actor: null | {
        /** Format: uuid */
        id: string;
        email: string;
        name: string;
      };
      /** @description The action, e.g. "deployment.rollback". Names never change. */
      action: string;
      target_type: string;
      target_id: string;
      /** @description The action's details. Never holds a secret. */
      metadata: {
        [key: string]: unknown;
      };
      /** @description The address the action came from; instance administrators only. */
      ip: string | null;
    };
    Invitation: {
      /** Format: uuid */
      id: string;
      /** Format: email */
      email: string;
      role: components["schemas"]["Role"];
      /** Format: uuid */
      invited_by: string | null;
      /** Format: date-time */
      created_at: string;
      /** Format: date-time */
      expires_at: string;
    };
    Token: {
      /** Format: uuid */
      id: string;
      name: string;
      /** @description First characters, e.g. nook_pat_ab3d */
      prefix: string;
      /** Format: date-time */
      created_at: string;
      /** Format: date-time */
      last_used_at: string | null;
      /** Format: date-time */
      expires_at: string | null;
    };
    DeviceAuthorization: {
      /** @description Secret; only the CLI keeps it. */
      device_code: string;
      user_code: string;
      /** Format: uri */
      verification_uri: string;
      /** Format: uri */
      verification_uri_complete: string;
      /** @description Seconds until the codes expire. */
      expires_in: number;
      /** @description Minimum seconds between polls. */
      interval: number;
    };
    AdminUser: components["schemas"]["User"] & {
      /** Format: date-time */
      disabled_at: string | null;
      sign_in_methods: ("password" | "google" | "github" | "oidc")[];
      /** @description Whether the user's password sign-ins need a code from an authenticator. */
      two_factor: boolean;
    };
    /** @enum {string} */
    NodeStatus: "joining" | "ready" | "suspect" | "dead" | "draining" | "removed";
    Heartbeat: {
      /**
       * Format: date-time
       * @description Control-plane time of receipt.
       */
      received_at: string;
      /** Format: int64 */
      memory_available_bytes: number;
      cpu_load_1m: number;
      /** Format: int64 */
      disk_free_bytes: number;
      running_containers: number;
      docker_reachable: boolean;
      agent_version: string;
      /** Format: int64 */
      uptime_seconds: number;
      builds_unavailable_reason?: string;
    };
    Node: {
      /** Format: uuid */
      id: string;
      name: string;
      status: components["schemas"]["NodeStatus"];
      draining: boolean;
      labels: {
        [key: string]: string;
      };
      hostname: string;
      addresses: string[];
      cpu_count: number;
      /** Format: int64 */
      memory_total_bytes: number;
      /** Format: int64 */
      disk_total_bytes: number;
      docker_version: string;
      agent_version: string;
      os: string;
      arch: string;
      /** @description Private address apps are published on. */
      advertise_address?: string;
      build_slots?: number;
      /** @description Why the node cannot build, with the fix; empty when it can. */
      builds_unavailable_reason?: string;
      /** @description Where app containers would reach an app database server on the node. */
      database_address?: string;
      database_port?: number;
      /** @description Why the node cannot host the app database server; empty when it can. */
      database_unavailable_reason?: string;
      /** Format: date-time */
      joined_at: string;
      /** Format: date-time */
      last_heartbeat_at: string | null;
      heartbeat: components["schemas"]["Heartbeat"] | null;
      /**
       * Format: date-time
       * @description When the node's current certificate expires; agents renew it once half its lifetime has passed.
       */
      certificate_expires_at: string | null;
      /** @description The certificate has expired (by the control plane's clock): the node cannot connect until it joins again as itself (`nook-agent join` with a new join token and its state directory). */
      certificate_expired: boolean;
    };
    NodeDetail: components["schemas"]["Node"] & {
      /** @description App instances still running or stopping on the node (zero once a drain is complete). */
      active_instances: number;
      /** @description Most recent first. */
      events: {
        from: components["schemas"]["NodeStatus"] | null;
        to: components["schemas"]["NodeStatus"];
        reason: string;
        /** Format: date-time */
        at: string;
      }[];
    };
    NodeInspection: {
      node: string;
      docker: {
        server_version: string;
        api_version: string;
        operating_system: string;
        kernel_version: string;
        architecture: string;
        cpus: number;
        /** Format: int64 */
        memory_total_bytes: number;
        storage_driver: string;
        containers_running: number;
        containers_total: number;
        images: number;
      };
      /** @description Containers carrying the label `nook.managed=true`. */
      containers: {
        id: string;
        name: string;
        image: string;
        state: string;
        status: string;
        labels: {
          [key: string]: string;
        };
        /** Format: date-time */
        created_at: string;
      }[];
    };
    JoinToken: {
      /** Format: uuid */
      id: string;
      /** @description First characters, e.g. nook_join_ab3d */
      prefix: string;
      max_uses: number;
      uses: number;
      /** Format: uuid */
      created_by: string | null;
      /** Format: date-time */
      created_at: string;
      /** Format: date-time */
      expires_at: string;
      /** Format: date-time */
      last_used_at: string | null;
      /** Format: date-time */
      revoked_at: string | null;
    };
    AppSlug: string;
    Access: {
      /** @enum {string} */
      mode: "workspace" | "restricted" | "public";
      /**
       * @description What applies; `public` falls back to `workspace` where the instance forbids public apps.
       * @enum {string}
       */
      effective: "workspace" | "restricted" | "public";
      public_allowed: boolean;
      grants: {
        email: string;
        /** Format: date-time */
        created_at: string;
      }[];
    };
    Route: {
      /** Format: uuid */
      app_id: string;
      host: string;
      workspace: string;
      app: string;
      /**
       * @description The effective mode.
       * @enum {string}
       */
      access: "workspace" | "restricted" | "public";
      /** @enum {string} */
      state:
        "running" | "unhealthy" | "starting" | "crashed" | "stopped" | "not_deployed" | "sleeping" | "waking";
      /** @description The instance's node address:port, when it is served. */
      upstream?: string;
    };
    Certificate: {
      data: string;
    };
    App: {
      /** Format: uuid */
      id: string;
      slug: components["schemas"]["AppSlug"];
      name: string;
      port: number;
      health_check_path: string;
      memory_mb: number;
      cpu_millicores: number;
      startup_timeout_seconds?: number;
      read_only_rootfs?: boolean;
      /** @enum {string} */
      desired_state?: "running" | "stopped";
      /**
       * Format: uri
       * @description Where visitors open the app: <scheme>://<app>--<workspace>.<apps domain>/
       */
      url?: string;
      /** @enum {string} */
      access_mode?: "workspace" | "restricted" | "public";
      /** @description Idle time before the app sleeps ("15m"), or "never". */
      sleep_after?: string;
      /** @description Number of deployments so far. */
      deployments: number;
      /** @description An instance admin let this app's image run as root; other apps' root images are refused at release. */
      run_as_root_allowed: boolean;
      /** Format: date-time */
      created_at: string;
    };
    AppListItem: components["schemas"]["App"] & {
      health: components["schemas"]["AppHealth"];
      live_deployment: number | null;
      latest_deployment: components["schemas"]["DeploymentSummary"] | null;
    };
    /**
     * @description Why Nook released the app itself (a change of its DATABASE_URL); empty when a person started the deployment.
     * @enum {string}
     */
    NookCause: "" | "database_created" | "database_moved" | "database_removed" | "database_password";
    DeploymentSummary: {
      number: number;
      status: components["schemas"]["DeploymentStatus"];
      /** Format: date-time */
      created_at: string;
      /** @description Email of who started it (null when Nook did). */
      created_by: string | null;
      nook_cause: components["schemas"]["NookCause"];
    };
    /** @enum {string} */
    AppHealth:
      | "running"
      | "starting"
      | "unhealthy"
      | "crashed"
      | "sleeping"
      | "waking"
      | "stopped"
      | "not_deployed"
      | "database_unavailable";
    AppDetail: components["schemas"]["App"] & {
      live_deployment: number | null;
      health: components["schemas"]["AppHealth"];
      /** Format: date-time */
      sleeping_since?: string | null;
      /**
       * @description Set while the app sleeps.
       * @enum {string}
       */
      sleep_reason?: "idle" | "evicted";
      /**
       * Format: date-time
       * @description When the gateways last saw a request for the app.
       */
      last_request_at?: string | null;
      instance: components["schemas"]["Instance"] | null;
    };
    Instance: {
      node: string;
      /** @enum {string} */
      state:
        "starting" | "healthy" | "unhealthy" | "stopping" | "stopped" | "crashed" | "failed" | "sleeping";
      /** @description The node's advertise address. */
      address: string;
      host_port: number | null;
      restart_count: number;
      last_error: string;
      /** Format: date-time */
      started_at: string | null;
      /** Format: date-time */
      last_healthy_at: string | null;
      /** @description Output of an instance that failed to start. */
      startup_log?: string;
      /** Format: date-time */
      created_at: string;
    };
    EnvVar: {
      key: string;
      /** @description Null for secrets. */
      value: string | null;
      secret: boolean;
      /** Format: date-time */
      updated_at: string;
    };
    EnvChange: {
      items: components["schemas"]["EnvVar"][];
      deployment: components["schemas"]["Deployment"] | null;
    };
    /** @enum {string} */
    DeploymentStatus:
      | "pending"
      | "uploading"
      | "queued"
      | "building"
      | "built"
      | "deploying"
      | "live"
      | "failed"
      | "superseded"
      | "rolled_back"
      | "cancelled";
    Build: {
      attempt: number;
      node: string;
      /** Format: date-time */
      dispatched_at: string;
      /** Format: date-time */
      started_at: string | null;
      /** Format: date-time */
      finished_at: string | null;
      /** @enum {string|null} */
      result: "succeeded" | "failed" | "timed_out" | "cancelled" | "infra_error" | "lost" | null;
      message: string;
    };
    Deployment: {
      number: number;
      status: components["schemas"]["DeploymentStatus"];
      source_size: number;
      source_sha256: string;
      image_digest: string | null;
      /** @description The image by digest, e.g. registry:5000/<workspace-id>/<app-id>@sha256:... */
      image: string | null;
      failure_reason: string;
      cancel_requested: boolean;
      /** Format: date-time */
      created_at: string;
      /** Format: date-time */
      queued_at: string | null;
      /** Format: date-time */
      building_at: string | null;
      /** Format: date-time */
      built_at: string | null;
      /** Format: date-time */
      failed_at: string | null;
      /** Format: date-time */
      canceled_at: string | null;
      /** @description The image was removed by retention. */
      image_deleted: boolean;
      builds?: components["schemas"]["Build"][];
      /** @enum {string} */
      kind?: "build" | "config" | "rollback";
      rollback_to?: number | null;
      /** Format: date-time */
      deploying_at?: string | null;
      /** Format: date-time */
      live_at?: string | null;
      /** Format: date-time */
      superseded_at?: string | null;
      /** Format: date-time */
      rolled_back_at?: string | null;
      instance?: components["schemas"]["Instance"];
      /** @description Email of who started the deployment (null when Nook did, or the user was deleted). */
      created_by: string | null;
      nook_cause: components["schemas"]["NookCause"];
    };
    Database: {
      app: string;
      /** @description The database's and its role's name. */
      name: string;
      /** @enum {string} */
      state: "creating" | "ready" | "deleting";
      /** @description Ready and its server accepts connections. */
      available: boolean;
      /**
       * Format: int64
       * @description As last measured (PostgreSQL cannot cap one database's size).
       */
      size_bytes: number;
      connections: number;
      connection_limit: number;
      last_error?: string;
      /** Format: date-time */
      created_at: string;
      /** Format: date-time */
      ready_at?: string | null;
      /** Format: date-time */
      password_rotated_at?: string | null;
      server?: {
        node?: string;
        /** @enum {string} */
        state?: "starting" | "running" | "stopping";
        generation?: number;
        /** Format: date-time */
        last_archived_at?: string | null;
        last_archived_wal?: string;
        /** Format: date-time */
        last_backup_at?: string | null;
        /** Format: int64 */
        archive_failures?: number;
      };
    };
    DatabaseDump: {
      /** Format: uuid */
      id: string;
      /** @enum {string} */
      state: "dumping" | "uploading" | "ready" | "failed";
      /** Format: int64 */
      size_bytes: number;
      error?: string;
      /** Format: date-time */
      created_at: string;
      /** Format: date-time */
      finished_at?: string | null;
      /** Format: date-time */
      expires_at: string;
      /** @description A presigned URL valid for a few minutes (ready dumps only). */
      download_url?: string;
    };
    DatabaseServer: {
      /** Format: uuid */
      id: string;
      generation: number;
      /** @enum {string} */
      state: "starting" | "running" | "stopping" | "fenced" | "removed" | "failed";
      node: string;
      address?: string;
      port?: number;
      /** @enum {string} */
      mode: "init" | "restore";
      /** @enum {string} */
      cause: "first" | "failover" | "planned" | "retry";
      /** Format: date-time */
      cause_at: string;
      /** Format: date-time */
      running_at?: string | null;
      last_error?: string;
      /** Format: int64 */
      archived_count: number;
      last_archived_wal?: string;
      /** Format: date-time */
      last_archived_at?: string | null;
      /** Format: int64 */
      archive_failures: number;
      last_failed_wal?: string;
      /** Format: date-time */
      last_failed_at?: string | null;
      /** Format: date-time */
      last_backup_at?: string | null;
      last_backup?: string;
      last_backup_error?: string;
      backup_running: boolean;
      /** Format: int64 */
      size_bytes: number;
      connections: number;
      /** Format: date-time */
      checked_at?: string | null;
      /** @description The last WAL segment a planned stop archived. */
      final_wal?: string;
      /** Format: date-time */
      fenced_at?: string | null;
      container_stopped: boolean;
      /** Format: date-time */
      tls_expires_at?: string | null;
    };
    DatabaseServerStatus: {
      enabled: boolean;
      /** Format: int64 */
      databases: number;
      /** @description Where backups and WAL go (s3://bucket/prefix). */
      storage: string;
      /** @description The most recent writes a crash may lose. */
      archive_timeout: string;
      backup_interval: string;
      retention: string;
      current?: components["schemas"]["DatabaseServer"];
      servers: components["schemas"]["DatabaseServer"][];
    };
    WorkspaceQuotaUsage: {
      quota: components["schemas"]["Quota"];
      usage: {
        /** Format: int64 */
        apps: number;
        /**
         * Format: int64
         * @description Memory the workspace's running instances reserve.
         */
        memory_mb: number;
        /** Format: int64 */
        databases: number;
        /**
         * Format: int64
         * @description Builds running now.
         */
        builds: number;
      };
    };
    WorkspaceUsage: {
      slug: components["schemas"]["Slug"];
      name: string;
      personal: boolean;
      /** Format: date-time */
      created_at: string;
      /** Format: int64 */
      members: number;
      quota: components["schemas"]["Quota"];
      usage: {
        /** Format: int64 */
        apps: number;
        /**
         * Format: int64
         * @description Memory the workspace's running instances reserve.
         */
        memory_mb: number;
        /** Format: int64 */
        databases: number;
        /**
         * Format: int64
         * @description Builds running now.
         */
        builds: number;
      };
    };
    AdminOverview: {
      nodes: {
        /** Format: int64 */
        total: number;
        /** Format: int64 */
        ready: number;
        /** Format: int64 */
        draining: number;
        /** Format: int64 */
        suspect: number;
        /** Format: int64 */
        dead: number;
        /** Format: int64 */
        joining: number;
      };
      apps: {
        /** Format: int64 */
        total: number;
        /** Format: int64 */
        running: number;
        /** Format: int64 */
        sleeping: number;
        /** Format: int64 */
        crashed: number;
        /** Format: int64 */
        stopped: number;
      };
      memory: {
        /**
         * Format: int64
         * @description The live nodes' memory.
         */
        total_bytes: number;
        /**
         * Format: int64
         * @description What running instances reserve.
         */
        reserved_mb: number;
        /**
         * Format: int64
         * @description What sleeping apps released.
         */
        freed_by_sleeping_mb: number;
        /** Format: int64 */
        sleeping_apps: number;
      };
      /** @description The app database server's state, empty when none runs. */
      database_server: string;
      /** @description The latest node state changes and app relocations, newest first. */
      events: {
        /** Format: date-time */
        at: string;
        /** @enum {string} */
        kind: "node" | "failover" | "drain";
        node: string;
        from?: string;
        to?: string;
        reason?: string;
        app?: string;
        workspace?: string;
      }[];
    };
    Quota: {
      max_apps: number;
      max_concurrent_builds: number;
      /** @description Memory the workspace's running instances may reserve. */
      max_memory_mb: number;
      /** @description App databases the workspace may have. */
      max_databases?: number;
      /** @description True when the instance defaults apply. */
      default: boolean;
    };
  };
  responses: {
    /** @description Invalid input. */
    Invalid: {
      headers: {
        [name: string]: unknown;
      };
      content: {
        "application/json": components["schemas"]["Error"];
      };
    };
    /** @description Missing, invalid, expired or revoked credentials. */
    Unauthenticated: {
      headers: {
        [name: string]: unknown;
      };
      content: {
        "application/json": components["schemas"]["Error"];
      };
    };
    /**
     * @description Not allowed: insufficient role (`forbidden`,
     *     `instance_admin_required`) or failed CSRF check (`csrf_failed`).
     */
    Forbidden: {
      headers: {
        [name: string]: unknown;
      };
      content: {
        "application/json": components["schemas"]["Error"];
      };
    };
    /** @description Does not exist, or belongs to a workspace you are not in. */
    NotFound: {
      headers: {
        [name: string]: unknown;
      };
      content: {
        "application/json": components["schemas"]["Error"];
      };
    };
    /** @description Conflicts with current state (e.g. `slug_taken`, `last_owner`). */
    Conflict: {
      headers: {
        [name: string]: unknown;
      };
      content: {
        "application/json": components["schemas"]["Error"];
      };
    };
    /** @description Too many requests; see the `Retry-After` header. */
    RateLimited: {
      headers: {
        "Retry-After"?: number;
        [name: string]: unknown;
      };
      content: {
        "application/json": components["schemas"]["Error"];
      };
    };
    /**
     * @description A dependency of the request is not available right now (for node
     *     commands: `node_not_connected`, `agent_disconnected`,
     *     `docker_unavailable`, `agent_error`).
     */
    Unavailable: {
      headers: {
        [name: string]: unknown;
      };
      content: {
        "application/json": components["schemas"]["Error"];
      };
    };
    /** @description The work did not finish in time (`command_timeout`). */
    Timeout: {
      headers: {
        [name: string]: unknown;
      };
      content: {
        "application/json": components["schemas"]["Error"];
      };
    };
    /** @description The body was not sent as application/json. */
    UnsupportedMediaType: {
      headers: {
        [name: string]: unknown;
      };
      content: {
        "application/json": components["schemas"]["Error"];
      };
    };
  };
  parameters: {
    Slug: components["schemas"]["Slug"];
    Limit: number;
    /** @description The node's name or ID. */
    NodeRef: string;
    AppSlug: components["schemas"]["AppSlug"];
    DeploymentNumber: number;
    /** @description Only the actions of the person with this email address. */
    AuditActor: string;
    /** @description One action ("deployment.rollback") or an area, the part before the dot ("deployment"). */
    AuditAction: string;
    /** @description Only entries about the app with this slug, including a deleted app of that name. */
    AuditApp: string;
    /** @description Only entries at or after this time. */
    AuditSince: string;
    /** @description Only entries before this time. */
    AuditUntil: string;
    /** @description The `next_cursor` of the previous page. */
    Cursor: string;
  };
  requestBodies: never;
  headers: never;
  pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
  liveness: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The process is serving HTTP. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": {
            /** @constant */
            status: "ok";
          };
        };
      };
    };
  };
  readiness: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Ready to serve traffic. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Readiness"];
        };
      };
      /** @description A dependency is unavailable; `failing` names it. */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Readiness"];
        };
      };
    };
  };
  metrics: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Metrics in the Prometheus text exposition format. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "text/plain": string;
        };
      };
    };
  };
  getMe: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The caller. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Me"];
        };
      };
      401: components["responses"]["Unauthenticated"];
    };
  };
  getSignIn: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The caller's sign-in methods. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["SignIn"];
        };
      };
      401: components["responses"]["Unauthenticated"];
    };
  };
  startLink: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        method: "google" | "github" | "oidc";
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Where to send the browser. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": {
            /** Format: uri */
            redirect_url: string;
          };
        };
      };
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      503: components["responses"]["Unavailable"];
    };
  };
  unlinkSignInMethod: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        method_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Removed. */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      409: components["responses"]["Conflict"];
    };
  };
  changePassword: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": {
          current: string;
          new: string;
        };
      };
    };
    responses: {
      /** @description Changed. */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      400: components["responses"]["Invalid"];
      401: components["responses"]["Unauthenticated"];
      409: components["responses"]["Conflict"];
      415: components["responses"]["UnsupportedMediaType"];
      429: components["responses"]["RateLimited"];
    };
  };
  addPassword: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": {
          password: string;
        };
      };
    };
    responses: {
      /** @description Added. */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      400: components["responses"]["Invalid"];
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      409: components["responses"]["Conflict"];
      415: components["responses"]["UnsupportedMediaType"];
    };
  };
  removePassword: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Removed. */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      409: components["responses"]["Conflict"];
    };
  };
  beginTwoFactor: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The new secret. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["TwoFactorSetup"];
        };
      };
      401: components["responses"]["Unauthenticated"];
      409: components["responses"]["Conflict"];
    };
  };
  enableTwoFactor: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": {
          code: string;
        };
      };
    };
    responses: {
      /** @description Two-factor is on. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["RecoveryCodes"];
        };
      };
      400: components["responses"]["Invalid"];
      401: components["responses"]["Unauthenticated"];
      409: components["responses"]["Conflict"];
      415: components["responses"]["UnsupportedMediaType"];
      429: components["responses"]["RateLimited"];
    };
  };
  disableTwoFactor: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Turned off. */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      409: components["responses"]["Conflict"];
    };
  };
  renewRecoveryCodes: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The new codes, shown only now. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["RecoveryCodes"];
        };
      };
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      409: components["responses"]["Conflict"];
    };
  };
  getServer: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description About this Nook installation. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["ServerInfo"];
        };
      };
      401: components["responses"]["Unauthenticated"];
    };
  };
  logout: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Signed out. */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
    };
  };
  startDeviceAuthorization: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": {
          /** @description Shown on the approval page. Default "nook CLI". */
          client_name?: string;
        };
      };
    };
    responses: {
      /** @description Device and user codes. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["DeviceAuthorization"];
        };
      };
      400: components["responses"]["Invalid"];
      415: components["responses"]["UnsupportedMediaType"];
      429: components["responses"]["RateLimited"];
    };
  };
  pollDeviceToken: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": {
          device_code: string;
        };
      };
    };
    responses: {
      /** @description The issued API token. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": {
            access_token: string;
            /** @constant */
            token_type: "Bearer";
            token: components["schemas"]["Token"];
          };
        };
      };
      /** @description Not (yet) approved; see `error.code`. */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Error"];
        };
      };
      415: components["responses"]["UnsupportedMediaType"];
      429: components["responses"]["RateLimited"];
    };
  };
  listWorkspaces: {
    parameters: {
      query?: {
        limit?: components["parameters"]["Limit"];
        /** @description The `next_cursor` of the previous page. */
        cursor?: components["parameters"]["Cursor"];
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description A page of workspaces. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Page"] & {
            items?: components["schemas"]["Workspace"][];
          };
        };
      };
      400: components["responses"]["Invalid"];
      401: components["responses"]["Unauthenticated"];
    };
  };
  createWorkspace: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": {
          name: string;
          slug: components["schemas"]["Slug"];
        };
      };
    };
    responses: {
      /** @description Created. */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Workspace"];
        };
      };
      400: components["responses"]["Invalid"];
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      409: components["responses"]["Conflict"];
    };
  };
  getWorkspace: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The workspace and your role in it. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Workspace"];
        };
      };
      401: components["responses"]["Unauthenticated"];
      404: components["responses"]["NotFound"];
    };
  };
  deleteWorkspace: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Deleted. */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      409: components["responses"]["Conflict"];
    };
  };
  updateWorkspace: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": {
          name: string;
        };
      };
    };
    responses: {
      /** @description Updated. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Workspace"];
        };
      };
      400: components["responses"]["Invalid"];
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
    };
  };
  listMembers: {
    parameters: {
      query?: {
        limit?: components["parameters"]["Limit"];
        /** @description The `next_cursor` of the previous page. */
        cursor?: components["parameters"]["Cursor"];
      };
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description A page of members. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Page"] & {
            items?: components["schemas"]["Member"][];
          };
        };
      };
      400: components["responses"]["Invalid"];
      401: components["responses"]["Unauthenticated"];
      404: components["responses"]["NotFound"];
    };
  };
  removeMember: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        user_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Removed, or was not a member. */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      409: components["responses"]["Conflict"];
    };
  };
  updateMember: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        user_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": {
          role: components["schemas"]["Role"];
        };
      };
    };
    responses: {
      /** @description Role changed. */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      400: components["responses"]["Invalid"];
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      409: components["responses"]["Conflict"];
    };
  };
  listInvitations: {
    parameters: {
      query?: {
        limit?: components["parameters"]["Limit"];
        /** @description The `next_cursor` of the previous page. */
        cursor?: components["parameters"]["Cursor"];
      };
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description A page of open, unexpired invitations. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Page"] & {
            items?: components["schemas"]["Invitation"][];
          };
        };
      };
      400: components["responses"]["Invalid"];
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
    };
  };
  createInvitation: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": {
          /** Format: email */
          email: string;
          role?: components["schemas"]["Role"];
        };
      };
    };
    responses: {
      /** @description Created. */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Invitation"];
        };
      };
      400: components["responses"]["Invalid"];
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      409: components["responses"]["Conflict"];
    };
  };
  revokeInvitation: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        invitation_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Revoked, or no longer open. */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
    };
  };
  listTokens: {
    parameters: {
      query?: {
        limit?: components["parameters"]["Limit"];
        /** @description The `next_cursor` of the previous page. */
        cursor?: components["parameters"]["Cursor"];
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description A page of tokens; revoked tokens are not listed. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Page"] & {
            items?: components["schemas"]["Token"][];
          };
        };
      };
      400: components["responses"]["Invalid"];
      401: components["responses"]["Unauthenticated"];
    };
  };
  createToken: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": {
          name: string;
          /** @description Omit for a token that never expires. */
          expires_in_days?: number | null;
        };
      };
    };
    responses: {
      /** @description Created. `token` is shown only in this response. */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": {
            token: string;
            metadata: components["schemas"]["Token"];
          };
        };
      };
      400: components["responses"]["Invalid"];
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      /** @description `too_many_tokens`: you already hold 100 active tokens. */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Error"];
        };
      };
    };
  };
  revokeToken: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        token_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Revoked, or already gone. */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
    };
  };
  listUsers: {
    parameters: {
      query?: {
        limit?: components["parameters"]["Limit"];
        /** @description The `next_cursor` of the previous page. */
        cursor?: components["parameters"]["Cursor"];
        /** @description Only the user with exactly this email address. */
        email?: string;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description A page of users. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Page"] & {
            items?: components["schemas"]["AdminUser"][];
          };
        };
      };
      400: components["responses"]["Invalid"];
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
    };
  };
  getSettings: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The settings, and the sign-in methods the installation offers. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["SignInSettings"];
        };
      };
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
    };
  };
  updateSettings: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": components["schemas"]["Settings"];
      };
    };
    responses: {
      /** @description The new settings, and the sign-in methods the installation offers. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["SignInSettings"];
        };
      };
      400: components["responses"]["Invalid"];
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      415: components["responses"]["UnsupportedMediaType"];
    };
  };
  updateUser: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        user_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": {
          disabled: boolean;
        };
      };
    };
    responses: {
      /** @description The user's new state. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AdminUser"];
        };
      };
      400: components["responses"]["Invalid"];
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      409: components["responses"]["Conflict"];
      415: components["responses"]["UnsupportedMediaType"];
    };
  };
  listNodes: {
    parameters: {
      query?: {
        limit?: components["parameters"]["Limit"];
        /** @description The `next_cursor` of the previous page. */
        cursor?: components["parameters"]["Cursor"];
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description A page of nodes. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Page"] & {
            items?: components["schemas"]["Node"][];
          };
        };
      };
      400: components["responses"]["Invalid"];
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
    };
  };
  setNodeLabels: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The node's name or ID. */
        node: components["parameters"]["NodeRef"];
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": {
          labels: {
            [key: string]: string;
          };
        };
      };
    };
    responses: {
      /** @description The node. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Node"];
        };
      };
      400: components["responses"]["Invalid"];
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
    };
  };
  getDatabaseServerStatus: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The status. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["DatabaseServerStatus"];
        };
      };
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
    };
  };
  failOverDatabaseServer: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": {
          /** @description The target node's name. */
          to: string;
        };
      };
    };
    responses: {
      /** @description The status after starting the move. */
      202: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["DatabaseServerStatus"];
        };
      };
      400: components["responses"]["Invalid"];
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      409: components["responses"]["Conflict"];
    };
  };
  removeDatabaseServer: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        server: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Removed. */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      409: components["responses"]["Conflict"];
    };
  };
  getNode: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The node's name or ID. */
        node: components["parameters"]["NodeRef"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The node. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["NodeDetail"];
        };
      };
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
    };
  };
  removeNode: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The node's name or ID. */
        node: components["parameters"]["NodeRef"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Removed. */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
    };
  };
  inspectNode: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The node's name or ID. */
        node: components["parameters"]["NodeRef"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The agent's answer. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["NodeInspection"];
        };
      };
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      503: components["responses"]["Unavailable"];
      504: components["responses"]["Timeout"];
    };
  };
  drainNode: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The node's name or ID. */
        node: components["parameters"]["NodeRef"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The node. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Node"];
        };
      };
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
    };
  };
  undrainNode: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The node's name or ID. */
        node: components["parameters"]["NodeRef"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The node. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Node"];
        };
      };
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
    };
  };
  listJoinTokens: {
    parameters: {
      query?: {
        limit?: components["parameters"]["Limit"];
        /** @description The `next_cursor` of the previous page. */
        cursor?: components["parameters"]["Cursor"];
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description A page of join tokens. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Page"] & {
            items?: components["schemas"]["JoinToken"][];
          };
        };
      };
      400: components["responses"]["Invalid"];
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
    };
  };
  createJoinToken: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": {
          /** @default 1 */
          max_uses?: number;
          /** @default 3600 */
          expires_in_seconds?: number;
        };
      };
    };
    responses: {
      /** @description Created. `token` is shown only in this response. */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": {
            token: string;
            /** @description gRPC address agents connect to (host:port). */
            server: string;
            /** @description Fingerprint of the agent CA certificate, for pinning. */
            ca_hash: string;
            /** @description Ready to run on the new node. */
            join_command: string;
            metadata: components["schemas"]["JoinToken"];
          };
        };
      };
      400: components["responses"]["Invalid"];
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      415: components["responses"]["UnsupportedMediaType"];
    };
  };
  revokeJoinToken: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        token_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Revoked, or already gone. */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
    };
  };
  listWorkspaceDatabases: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The databases, ordered by app. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": {
            items: components["schemas"]["Database"][];
          };
        };
      };
      401: components["responses"]["Unauthenticated"];
      404: components["responses"]["NotFound"];
    };
  };
  listWorkspaceAuditLog: {
    parameters: {
      query?: {
        limit?: components["parameters"]["Limit"];
        /** @description The `next_cursor` of the previous page. */
        cursor?: components["parameters"]["Cursor"];
        /** @description Only the actions of the person with this email address. */
        actor?: components["parameters"]["AuditActor"];
        /** @description One action ("deployment.rollback") or an area, the part before the dot ("deployment"). */
        action?: components["parameters"]["AuditAction"];
        /** @description Only entries about the app with this slug, including a deleted app of that name. */
        app?: components["parameters"]["AuditApp"];
        /** @description Only entries at or after this time. */
        since?: components["parameters"]["AuditSince"];
        /** @description Only entries before this time. */
        until?: components["parameters"]["AuditUntil"];
      };
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description A page of entries. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Page"] & {
            items?: components["schemas"]["AuditEntry"][];
          };
        };
      };
      400: components["responses"]["Invalid"];
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
    };
  };
  getWorkspaceUsage: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The quota and usage. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["WorkspaceQuotaUsage"];
        };
      };
      401: components["responses"]["Unauthenticated"];
      404: components["responses"]["NotFound"];
    };
  };
  listApps: {
    parameters: {
      query?: {
        limit?: components["parameters"]["Limit"];
        /** @description The `next_cursor` of the previous page. */
        cursor?: components["parameters"]["Cursor"];
      };
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description A page of apps, with each app's health and newest deployment. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Page"] & {
            items?: components["schemas"]["AppListItem"][];
          };
        };
      };
      400: components["responses"]["Invalid"];
      401: components["responses"]["Unauthenticated"];
      404: components["responses"]["NotFound"];
    };
  };
  createApp: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": {
          slug: components["schemas"]["AppSlug"];
          name?: string;
          port?: number;
          health_check_path?: string;
          memory_mb?: number;
          cpu_millicores?: number;
          /** @description Default 60; at most the installation's maximum. */
          startup_timeout_seconds?: number;
          read_only_rootfs?: boolean;
          /** @description Idle time before the app sleeps, e.g. "15m" (the default), or "never"; within the installation's minimum and maximum. */
          sleep_after?: string;
        };
      };
    };
    responses: {
      /** @description Created. */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["App"];
        };
      };
      400: components["responses"]["Invalid"];
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      409: components["responses"]["Conflict"];
      415: components["responses"]["UnsupportedMediaType"];
    };
  };
  getApp: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The app, its live deployment and instance. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AppDetail"];
        };
      };
      401: components["responses"]["Unauthenticated"];
      404: components["responses"]["NotFound"];
    };
  };
  deleteApp: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Deleted. */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
    };
  };
  updateApp: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": {
          port?: number;
          health_check_path?: string;
          memory_mb?: number;
          cpu_millicores?: number;
          startup_timeout_seconds?: number;
          read_only_rootfs?: boolean;
          /** @description A duration such as "15m", or "never". */
          sleep_after?: string;
        };
      };
    };
    responses: {
      /** @description The app after the change. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AppDetail"];
        };
      };
      400: components["responses"]["Invalid"];
      401: components["responses"]["Unauthenticated"];
      404: components["responses"]["NotFound"];
      415: components["responses"]["UnsupportedMediaType"];
    };
  };
  stopApp: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The app after the request. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AppDetail"];
        };
      };
      401: components["responses"]["Unauthenticated"];
      404: components["responses"]["NotFound"];
    };
  };
  startApp: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The app after the request. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AppDetail"];
        };
      };
      401: components["responses"]["Unauthenticated"];
      404: components["responses"]["NotFound"];
    };
  };
  wakeApp: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The app after the request ("waking", or "running" if it was awake). */
      202: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AppDetail"];
        };
      };
      401: components["responses"]["Unauthenticated"];
      404: components["responses"]["NotFound"];
      409: components["responses"]["Conflict"];
    };
  };
  getDatabase: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The database (never its password). */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Database"];
        };
      };
      401: components["responses"]["Unauthenticated"];
      404: components["responses"]["NotFound"];
    };
  };
  createDatabase: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The database, being created. */
      202: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Database"];
        };
      };
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      409: components["responses"]["Conflict"];
    };
  };
  deleteDatabase: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The database, being deleted. */
      202: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Database"];
        };
      };
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
    };
  };
  rotateDatabasePassword: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The database. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Database"];
        };
      };
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      409: components["responses"]["Conflict"];
    };
  };
  createDatabaseDump: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The dump, running. */
      202: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["DatabaseDump"];
        };
      };
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      409: components["responses"]["Conflict"];
    };
  };
  getDatabaseDump: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
        dump: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The dump; `download_url` is set when it is ready. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["DatabaseDump"];
        };
      };
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
    };
  };
  rollback: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": {
          /** @description Deployment number; 0 or omitted picks the previous live one. */
          to?: number;
        };
      };
    };
    responses: {
      /** @description The rollback deployment. */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Deployment"];
        };
      };
      400: components["responses"]["Invalid"];
      401: components["responses"]["Unauthenticated"];
      404: components["responses"]["NotFound"];
      409: components["responses"]["Conflict"];
      415: components["responses"]["UnsupportedMediaType"];
    };
  };
  getAppLogs: {
    parameters: {
      query?: {
        follow?: "1" | "true";
        /** @description Lines from the end to start with (0 = everything retained). */
        tail?: number;
        /** @description A duration such as `10m`, or an RFC 3339 time. */
        since?: string;
      };
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The output. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "text/event-stream": string;
        };
      };
      400: components["responses"]["Invalid"];
      401: components["responses"]["Unauthenticated"];
      404: components["responses"]["NotFound"];
      429: components["responses"]["RateLimited"];
      503: components["responses"]["Unavailable"];
    };
  };
  listEnv: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The variables, ordered by name. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": {
            items: components["schemas"]["EnvVar"][];
          };
        };
      };
      401: components["responses"]["Unauthenticated"];
      404: components["responses"]["NotFound"];
    };
  };
  setEnv: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": {
          vars: {
            [key: string]: string;
          };
          secret?: boolean;
        };
      };
    };
    responses: {
      /** @description The variables after the change and the deployment releasing them. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["EnvChange"];
        };
      };
      400: components["responses"]["Invalid"];
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      415: components["responses"]["UnsupportedMediaType"];
    };
  };
  unsetEnv: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
        key: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The variables after the change and the deployment releasing them. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["EnvChange"];
        };
      };
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
    };
  };
  getAccess: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The access policy and its grants. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Access"];
        };
      };
      401: components["responses"]["Unauthenticated"];
      404: components["responses"]["NotFound"];
    };
  };
  setAccess: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": {
          /** @enum {string} */
          mode: "workspace" | "restricted" | "public";
        };
      };
    };
    responses: {
      /** @description The policy after the change. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Access"];
        };
      };
      400: components["responses"]["Invalid"];
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      415: components["responses"]["UnsupportedMediaType"];
    };
  };
  grantAccess: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": {
          emails: string[];
        };
      };
    };
    responses: {
      /** @description The policy after the change. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Access"];
        };
      };
      400: components["responses"]["Invalid"];
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      415: components["responses"]["UnsupportedMediaType"];
    };
  };
  revokeAccess: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
        email: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The policy after the change. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Access"];
        };
      };
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
    };
  };
  listDeployments: {
    parameters: {
      query?: {
        limit?: components["parameters"]["Limit"];
        /** @description The `next_cursor` of the previous page. */
        cursor?: components["parameters"]["Cursor"];
      };
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description A page of deployments (without their build attempts). */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Page"] & {
            items?: components["schemas"]["Deployment"][];
          };
        };
      };
      400: components["responses"]["Invalid"];
      401: components["responses"]["Unauthenticated"];
      404: components["responses"]["NotFound"];
    };
  };
  createDeployment: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": {
          source_size: number;
          source_sha256: string;
        };
      };
    };
    responses: {
      /** @description Created; upload the archive next. */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": {
            deployment: components["schemas"]["Deployment"];
            upload: {
              /** Format: uri */
              url: string;
              /** @enum {string} */
              method: "PUT";
              headers: {
                [key: string]: string;
              };
              /** Format: date-time */
              expires_at: string;
            };
            max_source_bytes: number;
          };
        };
      };
      400: components["responses"]["Invalid"];
      401: components["responses"]["Unauthenticated"];
      404: components["responses"]["NotFound"];
      415: components["responses"]["UnsupportedMediaType"];
    };
  };
  getDeployment: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
        number: components["parameters"]["DeploymentNumber"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The deployment. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Deployment"];
        };
      };
      401: components["responses"]["Unauthenticated"];
      404: components["responses"]["NotFound"];
    };
  };
  confirmUpload: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
        number: components["parameters"]["DeploymentNumber"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Queued (or cancelled as superseded). */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Deployment"];
        };
      };
      401: components["responses"]["Unauthenticated"];
      404: components["responses"]["NotFound"];
      409: components["responses"]["Conflict"];
    };
  };
  cancelDeployment: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
        number: components["parameters"]["DeploymentNumber"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The deployment after the request. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Deployment"];
        };
      };
      401: components["responses"]["Unauthenticated"];
      404: components["responses"]["NotFound"];
      409: components["responses"]["Conflict"];
    };
  };
  getBuildLog: {
    parameters: {
      query?: {
        follow?: "1";
      };
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
        number: components["parameters"]["DeploymentNumber"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The log. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "text/plain": string;
          "text/event-stream": string;
        };
      };
      401: components["responses"]["Unauthenticated"];
      404: components["responses"]["NotFound"];
    };
  };
  getAdminOverview: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The overview. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AdminOverview"];
        };
      };
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
    };
  };
  listAuditLog: {
    parameters: {
      query?: {
        limit?: components["parameters"]["Limit"];
        /** @description The `next_cursor` of the previous page. */
        cursor?: components["parameters"]["Cursor"];
        /** @description Only this workspace's entries (none if no workspace has this slug). */
        workspace?: components["schemas"]["Slug"];
        /** @description Only the actions of the person with this email address. */
        actor?: components["parameters"]["AuditActor"];
        /** @description One action ("deployment.rollback") or an area, the part before the dot ("deployment"). */
        action?: components["parameters"]["AuditAction"];
        /** @description Only entries about the app with this slug, including a deleted app of that name. */
        app?: components["parameters"]["AuditApp"];
        /** @description Only entries at or after this time. */
        since?: components["parameters"]["AuditSince"];
        /** @description Only entries before this time. */
        until?: components["parameters"]["AuditUntil"];
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description A page of entries. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Page"] & {
            items?: components["schemas"]["AuditEntry"][];
          };
        };
      };
      400: components["responses"]["Invalid"];
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
    };
  };
  listWorkspaceUsage: {
    parameters: {
      query?: {
        limit?: components["parameters"]["Limit"];
        /** @description The `next_cursor` of the previous page. */
        cursor?: components["parameters"]["Cursor"];
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description A page of workspaces, ordered by slug. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Page"] & {
            items?: components["schemas"]["WorkspaceUsage"][];
          };
        };
      };
      400: components["responses"]["Invalid"];
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
    };
  };
  getQuota: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The effective quota. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Quota"];
        };
      };
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
    };
  };
  setQuota: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": {
          max_apps: number;
          max_concurrent_builds: number;
          /** @description Omitted keeps the current memory quota. */
          max_memory_mb?: number;
          /** @description Omitted keeps the current database quota. */
          max_databases?: number;
        };
      };
    };
    responses: {
      /** @description The new quota. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Quota"];
        };
      };
      400: components["responses"]["Invalid"];
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      415: components["responses"]["UnsupportedMediaType"];
    };
  };
  setRunAsRoot: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        slug: components["parameters"]["Slug"];
        app: components["parameters"]["AppSlug"];
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": {
          allowed: boolean;
        };
      };
    };
    responses: {
      /** @description The app. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["App"];
        };
      };
      400: components["responses"]["Invalid"];
      401: components["responses"]["Unauthenticated"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      415: components["responses"]["UnsupportedMediaType"];
    };
  };
  openGCWindow: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": {
          ttl_seconds: number;
        };
      };
    };
    responses: {
      /** @description The window is open. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": {
            ttl_seconds?: number;
          };
        };
      };
      400: components["responses"]["Invalid"];
      401: components["responses"]["Unauthenticated"];
      409: components["responses"]["Conflict"];
    };
  };
  closeGCWindow: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Closed; builds resume. */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      401: components["responses"]["Unauthenticated"];
    };
  };
  listRoutes: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The route table. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": {
            routes: components["schemas"]["Route"][];
          };
        };
      };
      /** @description Not a gateway (the internal API does not reveal itself). */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
    };
  };
  getRoute: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        app_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The route. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Route"];
        };
      };
      /** @description The app does not exist (or not a gateway). */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
    };
  };
  wakeAppForGateway: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        app_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description "waking" (this call woke it) or "awake" (it was awake or being woken). */
      202: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": {
            /** @enum {string} */
            state: "waking" | "awake";
          };
        };
      };
      /** @description The app does not exist (or not a gateway). */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
    };
  };
  knownHost: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        host: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The auth host or an existing app's host. */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Unknown host (or not a gateway). */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
    };
  };
  exchangeVisitorCode: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": {
          code: string;
          host: string;
        };
      };
    };
    responses: {
      /** @description The session token (shown once) for a host-only cookie. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": {
            token: string;
            /** Format: date-time */
            expires_at: string;
            return_path: string;
          };
        };
      };
      400: components["responses"]["Invalid"];
      /** @description Not a gateway. */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
    };
  };
  checkVisitorSession: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": {
          token: string;
          host: string;
        };
      };
    };
    responses: {
      /** @description `ok` (proxy, with the identity), `denied` (403) or `invalid` (sign in again). */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": {
            /** @enum {string} */
            status: "ok" | "denied" | "invalid";
            email?: string;
            name?: string;
          };
        };
      };
      400: components["responses"]["Invalid"];
      /** @description Not a gateway. */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
    };
  };
  signOutVisitor: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": {
          token: string;
        };
      };
    };
    responses: {
      /** @description Revoked (or already gone). */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      400: components["responses"]["Invalid"];
      /** @description Not a gateway. */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
    };
  };
  getCertificate: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        name: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The data, decrypted. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Certificate"];
        };
      };
      /** @description Nothing stored under this name (or not a gateway). */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
    };
  };
  putCertificate: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        name: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": components["schemas"]["Certificate"];
      };
    };
    responses: {
      /** @description Stored. */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      400: components["responses"]["Invalid"];
      /** @description Not a gateway. */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
    };
  };
  deleteCertificate: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        name: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Removed (or already gone). */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Not a gateway. */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
    };
  };
}

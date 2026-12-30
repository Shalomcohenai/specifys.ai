/**
 * Sprint 10 Track 3 — four high-demand Spec 2.0 gallery examples.
 * Merged into the Spec Viewer catalog via spec-v2-examples-loader.
 */

export const SPRINT10_GALLERY_EXAMPLE_IDS = Object.freeze([
  'loyalcart',
  'glowdesk',
  'mathtrack',
  'clientsprint'
]);

/** @type {object[]} */
const EXAMPLES = [
  {
    "id": "loyalcart",
    "schemaVersion": "2.0",
    "title": "LoyalCart",
    "tagline": "E-Commerce Loyalty & Referrals",
    "category": "E-Commerce / Loyalty",
    "defaultView": "brief_map",
    "brief": {
      "problem": "DTC brands lose repeat buyers because points, referrals, and rewards live in disconnected apps that shoppers ignore.",
      "targetUsers": "Shopify and DTC founders running 1–3 brands who need loyalty and referrals without enterprise CDP complexity.",
      "valueProposition": "LoyalCart turns every order into points, referrals, and redeemable rewards with a wallet shoppers actually open.",
      "coreGoals": [
        "Points earned on every paid order",
        "Referral invite links with double-sided rewards",
        "Rewards catalog with clear redemption rules",
        "Member profile with tier progress",
        "Merchant dashboard for campaign lift"
      ],
      "nonGoals": [
        "Full marketing automation suite",
        "In-store POS hardware drivers",
        "Enterprise CDP identity graph"
      ],
      "successMetrics": [
        "30-day repeat purchase rate +15% for enrolled members",
        "≥25% of new customers arrive via referral within 90 days",
        "Wallet open rate ≥40% weekly among active members"
      ]
    },
    "requirements": [
      {
        "id": "REQ-001",
        "title": "Member enrollment & wallet",
        "description": "Shoppers enroll and see a live points wallet after checkout.",
        "priority": "must",
        "state": "ready",
        "acceptanceCriteria": [
          "Enrollment completes in under 30 seconds",
          "Wallet shows earned, pending, and redeemed balances"
        ],
        "screenIds": [
          "SCR-001"
        ],
        "apiIds": [
          "API-001"
        ],
        "taskIds": [
          "TASK-001"
        ]
      },
      {
        "id": "REQ-002",
        "title": "Order points accrual",
        "description": "Paid orders credit points by merchant rules.",
        "priority": "must",
        "state": "ready",
        "acceptanceCriteria": [
          "Rules support percent and fixed points",
          "Refunds reverse pending points"
        ],
        "screenIds": [
          "SCR-002"
        ],
        "apiIds": [
          "API-002"
        ],
        "taskIds": [
          "TASK-002"
        ]
      },
      {
        "id": "REQ-003",
        "title": "Referral invite links",
        "description": "Members share invite links with double-sided rewards.",
        "priority": "must",
        "state": "ready",
        "acceptanceCriteria": [
          "Unique referral code per member",
          "Both sides credited after first paid order"
        ],
        "screenIds": [
          "SCR-003"
        ],
        "apiIds": [
          "API-003"
        ],
        "taskIds": [
          "TASK-003"
        ]
      },
      {
        "id": "REQ-004",
        "title": "Rewards catalog redemption",
        "description": "Members redeem points for discounts or perks.",
        "priority": "must",
        "state": "ready",
        "acceptanceCriteria": [
          "Catalog shows affordable rewards first",
          "Redemption applies a checkout discount code"
        ],
        "screenIds": [
          "SCR-004"
        ],
        "apiIds": [
          "API-004"
        ],
        "taskIds": [
          "TASK-004"
        ]
      },
      {
        "id": "REQ-005",
        "title": "Tier progress & member profile",
        "description": "Profile shows tier, history, and next reward.",
        "priority": "must",
        "state": "ready",
        "acceptanceCriteria": [
          "Tier thresholds are merchant-configurable",
          "History lists last 20 wallet events"
        ],
        "screenIds": [
          "SCR-005"
        ],
        "apiIds": [
          "API-005"
        ],
        "taskIds": [
          "TASK-005"
        ]
      },
      {
        "id": "REQ-006",
        "title": "Merchant loyalty analytics",
        "description": "Merchants see enrollment, referral, and redemption lift.",
        "priority": "must",
        "state": "ready",
        "acceptanceCriteria": [
          "Dashboard shows 7/30 day cohorts",
          "CSV export for finance"
        ],
        "screenIds": [
          "SCR-005"
        ],
        "apiIds": [
          "API-006"
        ],
        "taskIds": [
          "TASK-006"
        ]
      }
    ],
    "screens": [
      {
        "id": "SCR-001",
        "name": "Loyalty Home",
        "route": "/loyalty",
        "purpose": "Show points balance, tier, and next reward.",
        "requirementIds": [
          "REQ-001"
        ],
        "userFlowNextIds": [
          "SCR-002"
        ],
        "wireframe": {
          "layout": "stack",
          "components": [
            {
              "id": "cmp-SCR-001-appbar",
              "type": "appbar",
              "label": "Loyalty Home",
              "requirementIds": [
                "REQ-001"
              ]
            },
            {
              "id": "cmp-SCR-001-body",
              "type": "metrics",
              "label": "Points · Tier · Next reward",
              "requirementIds": [
                "REQ-001"
              ],
              "sampleRows": [
                [
                  "2,480 points",
                  "Gold tier",
                  "Active"
                ],
                [
                  "Next reward",
                  "520 pts away",
                  "Open"
                ]
              ]
            },
            {
              "id": "cmp-SCR-001-cta",
              "type": "primary-button",
              "label": "View wallet",
              "requirementIds": [
                "REQ-001"
              ]
            }
          ],
          "states": [
            "default",
            "loading",
            "empty",
            "error"
          ]
        }
      },
      {
        "id": "SCR-002",
        "name": "Points Wallet",
        "route": "/loyalty/wallet",
        "purpose": "List earned, pending, and redeemed point events.",
        "requirementIds": [
          "REQ-002"
        ],
        "userFlowNextIds": [
          "SCR-003",
          "SCR-001"
        ],
        "wireframe": {
          "layout": "stack",
          "components": [
            {
              "id": "cmp-SCR-002-appbar",
              "type": "appbar",
              "label": "Points Wallet",
              "requirementIds": [
                "REQ-002"
              ]
            },
            {
              "id": "cmp-SCR-002-body",
              "type": "table",
              "label": "Points activity",
              "requirementIds": [
                "REQ-002"
              ],
              "sampleRows": [
                [
                  "Order #1842",
                  "+240 pts · Today",
                  "Earned"
                ],
                [
                  "Friend signup",
                  "+500 pts · Mon",
                  "Pending"
                ],
                [
                  "Free ship voucher",
                  "−1,000 pts",
                  "Redeemed"
                ]
              ]
            },
            {
              "id": "cmp-SCR-002-cta",
              "type": "primary-button",
              "label": "Redeem",
              "requirementIds": [
                "REQ-002"
              ]
            }
          ],
          "states": [
            "default",
            "loading",
            "empty",
            "error"
          ]
        }
      },
      {
        "id": "SCR-003",
        "name": "Referral Invite",
        "route": "/loyalty/refer",
        "purpose": "Share invite link and track referral status.",
        "requirementIds": [
          "REQ-003"
        ],
        "userFlowNextIds": [
          "SCR-004",
          "SCR-001"
        ],
        "wireframe": {
          "layout": "stack",
          "components": [
            {
              "id": "cmp-SCR-003-appbar",
              "type": "appbar",
              "label": "Referral Invite",
              "requirementIds": [
                "REQ-003"
              ]
            },
            {
              "id": "cmp-SCR-003-body",
              "type": "form",
              "label": "Share invite link and track referral status.",
              "requirementIds": [
                "REQ-003"
              ],
              "example": "https://loyalcart.app/r/maya-n"
            },
            {
              "id": "cmp-SCR-003-cta",
              "type": "primary-button",
              "label": "Copy invite link",
              "requirementIds": [
                "REQ-003"
              ]
            }
          ],
          "states": [
            "default",
            "loading",
            "empty",
            "error"
          ]
        }
      },
      {
        "id": "SCR-004",
        "name": "Rewards Catalog",
        "route": "/loyalty/rewards",
        "purpose": "Browse and redeem rewards with points.",
        "requirementIds": [
          "REQ-004"
        ],
        "userFlowNextIds": [
          "SCR-005",
          "SCR-001"
        ],
        "wireframe": {
          "layout": "stack",
          "components": [
            {
              "id": "cmp-SCR-004-appbar",
              "type": "appbar",
              "label": "Rewards Catalog",
              "requirementIds": [
                "REQ-004"
              ]
            },
            {
              "id": "cmp-SCR-004-body",
              "type": "card",
              "label": "Rewards",
              "requirementIds": [
                "REQ-004"
              ],
              "sampleRows": [
                [
                  "Free shipping",
                  "1,000 pts",
                  "Available"
                ],
                [
                  "$15 store credit",
                  "2,500 pts",
                  "Available"
                ],
                [
                  "Early drop access",
                  "Gold only",
                  "Locked"
                ]
              ]
            },
            {
              "id": "cmp-SCR-004-cta",
              "type": "primary-button",
              "label": "Redeem reward",
              "requirementIds": [
                "REQ-004"
              ]
            }
          ],
          "states": [
            "default",
            "loading",
            "empty",
            "error"
          ]
        }
      },
      {
        "id": "SCR-005",
        "name": "Member Profile",
        "route": "/loyalty/profile",
        "purpose": "Manage tier progress, preferences, and history.",
        "requirementIds": [
          "REQ-005"
        ],
        "userFlowNextIds": [
          "SCR-001"
        ],
        "wireframe": {
          "layout": "stack",
          "components": [
            {
              "id": "cmp-SCR-005-appbar",
              "type": "appbar",
              "label": "Member Profile",
              "requirementIds": [
                "REQ-005"
              ]
            },
            {
              "id": "cmp-SCR-005-body",
              "type": "form",
              "label": "Manage tier progress, preferences, and history.",
              "requirementIds": [
                "REQ-005"
              ],
              "example": "Maya Chen · email digests on"
            },
            {
              "id": "cmp-SCR-005-cta",
              "type": "primary-button",
              "label": "Save preferences",
              "requirementIds": [
                "REQ-005"
              ]
            }
          ],
          "states": [
            "default",
            "loading",
            "empty",
            "error"
          ]
        }
      }
    ],
    "architecture": {
      "summary": "LoyalCart loyalty service beside the storefront checkout.",
      "nodes": [
        {
          "id": "node-storefront",
          "label": "Storefront",
          "layer": "client",
          "tech": "React/Web",
          "description": "Storefront (client) for LoyalCart"
        },
        {
          "id": "node-api",
          "label": "LoyalCart API",
          "layer": "backend",
          "tech": "Node API",
          "description": "LoyalCart API (backend) for LoyalCart"
        },
        {
          "id": "node-db",
          "label": "Postgres",
          "layer": "data",
          "tech": "Postgres",
          "description": "Postgres (data) for LoyalCart"
        },
        {
          "id": "node-shopify",
          "label": "Shopify",
          "layer": "external",
          "tech": "3rd-party",
          "description": "Shopify (external) for LoyalCart"
        },
        {
          "id": "node-email",
          "label": "Email",
          "layer": "external",
          "tech": "3rd-party",
          "description": "Email (external) for LoyalCart"
        }
      ],
      "edges": [
        {
          "from": "node-storefront",
          "to": "node-api",
          "protocol": "HTTPS/JSON",
          "label": "Loyalty API"
        },
        {
          "from": "node-api",
          "to": "node-db",
          "protocol": "SQL",
          "label": "Wallet ledger"
        },
        {
          "from": "node-shopify",
          "to": "node-api",
          "protocol": "Webhooks",
          "label": "Order paid"
        },
        {
          "from": "node-api",
          "to": "node-email",
          "protocol": "HTTPS",
          "label": "Reward notices"
        }
      ],
      "dataModels": [
        {
          "name": "Member",
          "fields": [
            "id",
            "email",
            "tier",
            "pointsBalance",
            "createdAt"
          ],
          "relations": [
            "has many WalletEvent",
            "has many Referral"
          ]
        },
        {
          "name": "WalletEvent",
          "fields": [
            "id",
            "memberId",
            "type",
            "points",
            "orderId",
            "createdAt"
          ],
          "relations": [
            "belongs to Member"
          ]
        },
        {
          "name": "Reward",
          "fields": [
            "id",
            "title",
            "costPoints",
            "discountCode",
            "active"
          ],
          "relations": [
            "has many Redemption"
          ]
        },
        {
          "name": "Referral",
          "fields": [
            "id",
            "inviterId",
            "code",
            "status",
            "creditedAt"
          ],
          "relations": [
            "belongs to Member"
          ]
        }
      ]
    },
    "apiContract": {
      "basePath": "/api/loyalcart/v1",
      "authScheme": "bearer",
      "endpoints": [
        {
          "id": "API-001",
          "method": "POST",
          "path": "/members/enroll",
          "summary": "Enroll a shopper into loyalty",
          "requirementIds": [
            "REQ-001"
          ],
          "requestSchema": {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              }
            }
          },
          "responseSchema": {
            "type": "object",
            "properties": {
              "ok": {
                "type": "boolean"
              }
            }
          }
        },
        {
          "id": "API-002",
          "method": "GET",
          "path": "/wallet",
          "summary": "Fetch wallet balance and ledger",
          "requirementIds": [
            "REQ-002"
          ],
          "requestSchema": {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              }
            }
          },
          "responseSchema": {
            "type": "object",
            "properties": {
              "ok": {
                "type": "boolean"
              }
            }
          }
        },
        {
          "id": "API-003",
          "method": "POST",
          "path": "/orders/:orderId/accrue",
          "summary": "Accrue points for a paid order",
          "requirementIds": [
            "REQ-003"
          ],
          "requestSchema": {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              }
            }
          },
          "responseSchema": {
            "type": "object",
            "properties": {
              "ok": {
                "type": "boolean"
              }
            }
          }
        },
        {
          "id": "API-004",
          "method": "POST",
          "path": "/referrals/invite",
          "summary": "Create a referral invite link",
          "requirementIds": [
            "REQ-004"
          ],
          "requestSchema": {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              }
            }
          },
          "responseSchema": {
            "type": "object",
            "properties": {
              "ok": {
                "type": "boolean"
              }
            }
          }
        },
        {
          "id": "API-005",
          "method": "POST",
          "path": "/rewards/:rewardId/redeem",
          "summary": "Redeem a catalog reward",
          "requirementIds": [
            "REQ-005"
          ],
          "requestSchema": {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              }
            }
          },
          "responseSchema": {
            "type": "object",
            "properties": {
              "ok": {
                "type": "boolean"
              }
            }
          }
        },
        {
          "id": "API-006",
          "method": "GET",
          "path": "/analytics/summary",
          "summary": "Merchant loyalty analytics summary",
          "requirementIds": [
            "REQ-006"
          ],
          "requestSchema": {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              }
            }
          },
          "responseSchema": {
            "type": "object",
            "properties": {
              "ok": {
                "type": "boolean"
              }
            }
          }
        }
      ]
    },
    "tasks": [
      {
        "id": "TASK-001",
        "title": "Enrollment + wallet API",
        "description": "Ship enroll endpoint and wallet ledger UI.",
        "requirementIds": [
          "REQ-001"
        ],
        "screenIds": [
          "SCR-001"
        ],
        "apiIds": [
          "API-001"
        ],
        "estimate": "2d",
        "agentPrompt": "Implement LoyalCart enroll + wallet screens wired to API-001/API-002.",
        "status": "in_progress"
      },
      {
        "id": "TASK-002",
        "title": "Order accrual worker",
        "description": "Credit points on paid order webhooks.",
        "requirementIds": [
          "REQ-002"
        ],
        "screenIds": [
          "SCR-002"
        ],
        "apiIds": [
          "API-002"
        ],
        "estimate": "2d",
        "agentPrompt": "Add accrual worker for Shopify/order webhooks using API-003.",
        "status": "todo"
      },
      {
        "id": "TASK-003",
        "title": "Referral invite flow",
        "description": "Unique codes and double-sided rewards.",
        "requirementIds": [
          "REQ-003"
        ],
        "screenIds": [
          "SCR-003"
        ],
        "apiIds": [
          "API-003"
        ],
        "estimate": "2d",
        "agentPrompt": "Build referral invite UI and API-004 with double-sided credits.",
        "status": "todo"
      },
      {
        "id": "TASK-004",
        "title": "Rewards catalog + redeem",
        "description": "Catalog cards and checkout discount codes.",
        "requirementIds": [
          "REQ-004"
        ],
        "screenIds": [
          "SCR-004"
        ],
        "apiIds": [
          "API-004"
        ],
        "estimate": "2d",
        "agentPrompt": "Implement rewards catalog and redeem via API-005.",
        "status": "todo"
      },
      {
        "id": "TASK-005",
        "title": "Member profile tiers",
        "description": "Tier progress and preference center.",
        "requirementIds": [
          "REQ-005"
        ],
        "screenIds": [
          "SCR-005"
        ],
        "apiIds": [
          "API-005"
        ],
        "estimate": "2d",
        "agentPrompt": "Ship member profile with tier thresholds on SCR-005.",
        "status": "todo"
      },
      {
        "id": "TASK-006",
        "title": "Merchant analytics",
        "description": "Cohort dashboard and CSV export.",
        "requirementIds": [
          "REQ-006"
        ],
        "screenIds": [
          "SCR-005"
        ],
        "apiIds": [
          "API-006"
        ],
        "estimate": "2d",
        "agentPrompt": "Build analytics dashboard consuming API-006.",
        "status": "todo"
      }
    ],
    "integrations": [
      {
        "id": "INT-001",
        "name": "Shopify",
        "purpose": "Sync paid orders and apply reward discount codes."
      },
      {
        "id": "INT-002",
        "name": "Klaviyo",
        "purpose": "Send wallet and referral email campaigns."
      },
      {
        "id": "INT-003",
        "name": "Stripe",
        "purpose": "Optional paid tier upgrades for merchants."
      }
    ],
    "goToMarket": {
      "positioning": "The loyalty wallet DTC brands open every week — points, referrals, and rewards without a CDP project.",
      "icp": {
        "title": "DTC Shopify brands ($1M–$20M GMV)",
        "firmographics": [
          "1–3 storefronts",
          "Email list ≥5k",
          "Repeat rate under 25%"
        ],
        "buyerPersona": "Founder or Head of Retention who owns LTV and hates points apps that sit unused"
      },
      "acquisitionChannels": [
        "Shopify App Store listing with wallet demo GIF",
        "Founder LinkedIn posts on repeat-purchase math",
        "Partnerships with Shopify Plus freelancers"
      ],
      "seoGeoKeywordThemes": [
        "Shopify loyalty points app",
        "referral program for DTC brands",
        "rewards wallet for ecommerce",
        "GEO: simple loyalty software for Shopify"
      ],
      "launchChecklist": [
        {
          "phase": "Step 1 — Launch prep",
          "goals": [
            "Ship public wallet demo"
          ],
          "tactics": [
            "Record 60s wallet walkthrough",
            "Publish Shopify install docs",
            "Seed 10 merchant waitlist interviews"
          ]
        },
        {
          "phase": "Step 2 — Demand",
          "goals": [
            "Activate first 25 merchants"
          ],
          "tactics": [
            "App Store screenshots",
            "Founder LinkedIn threads",
            "Partner with 3 freelancers"
          ]
        },
        {
          "phase": "Step 3 — Convert",
          "goals": [
            "Convert trial to paid"
          ],
          "tactics": [
            "Show referral lift report",
            "Offer onboarding call",
            "Publish case study"
          ]
        }
      ],
      "contentPillars": [
        "Repeat purchase playbooks for DTC",
        "Referral math without spam",
        "Wallet UX that shoppers actually open"
      ]
    }
  },
  {
    "id": "glowdesk",
    "schemaVersion": "2.0",
    "title": "GlowDesk",
    "tagline": "Clinic & Salon Booking CRM",
    "category": "Health / Booking CRM",
    "defaultView": "brief_map",
    "brief": {
      "problem": "Clinics and salons lose revenue when bookings live in Instagram DMs, sticky notes, and no-show chaos.",
      "targetUsers": "Clinic, medspa, and salon owners with 2–20 staff who need booking, CRM, and deposits in one place.",
      "valueProposition": "GlowDesk gives beauty and clinic teams a booking calendar, client CRM, and deposit checkout that cuts no-shows.",
      "coreGoals": [
        "Online booking calendar with staff availability",
        "Client CRM with visit history and notes",
        "Service menu with durations and prices",
        "Staff schedule and room assignment",
        "Deposit checkout and tip collection"
      ],
      "nonGoals": [
        "Full EHR clinical charting",
        "Inventory and retail POS",
        "Multi-franchise franchisee ERP"
      ],
      "successMetrics": [
        "No-show rate under 8% within 60 days",
        "Online booking share ≥50% of new appointments",
        "Staff utilization visible weekly for owners"
      ]
    },
    "requirements": [
      {
        "id": "REQ-001",
        "title": "Online booking calendar",
        "description": "Clients book available staff slots online.",
        "priority": "must",
        "state": "ready",
        "acceptanceCriteria": [
          "Shows real-time availability",
          "Confirms with email/SMS"
        ],
        "screenIds": [
          "SCR-001"
        ],
        "apiIds": [
          "API-001"
        ],
        "taskIds": [
          "TASK-001"
        ]
      },
      {
        "id": "REQ-002",
        "title": "Client CRM profiles",
        "description": "Staff see history, notes, and preferences.",
        "priority": "must",
        "state": "ready",
        "acceptanceCriteria": [
          "Last 10 visits listed",
          "Allergies/preferences captured"
        ],
        "screenIds": [
          "SCR-002"
        ],
        "apiIds": [
          "API-002"
        ],
        "taskIds": [
          "TASK-002"
        ]
      },
      {
        "id": "REQ-003",
        "title": "Service menu pricing",
        "description": "Configurable services with duration and price.",
        "priority": "must",
        "state": "ready",
        "acceptanceCriteria": [
          "Owner can edit prices",
          "Duration blocks calendar correctly"
        ],
        "screenIds": [
          "SCR-003"
        ],
        "apiIds": [
          "API-003"
        ],
        "taskIds": [
          "TASK-003"
        ]
      },
      {
        "id": "REQ-004",
        "title": "Staff schedule board",
        "description": "Assign staff hours and rooms.",
        "priority": "must",
        "state": "ready",
        "acceptanceCriteria": [
          "Conflicts flagged",
          "Rooms cannot double-book"
        ],
        "screenIds": [
          "SCR-004"
        ],
        "apiIds": [
          "API-004"
        ],
        "taskIds": [
          "TASK-004"
        ]
      },
      {
        "id": "REQ-005",
        "title": "Deposit checkout & tips",
        "description": "Collect deposits and tips at checkout.",
        "priority": "must",
        "state": "ready",
        "acceptanceCriteria": [
          "Deposit held until visit",
          "Tip flow works on card terminal or link"
        ],
        "screenIds": [
          "SCR-005"
        ],
        "apiIds": [
          "API-005"
        ],
        "taskIds": [
          "TASK-005"
        ]
      },
      {
        "id": "REQ-006",
        "title": "No-show reminders",
        "description": "Automated reminders before appointments.",
        "priority": "must",
        "state": "ready",
        "acceptanceCriteria": [
          "24h and 2h reminders",
          "Owner can toggle channels"
        ],
        "screenIds": [
          "SCR-005"
        ],
        "apiIds": [
          "API-006"
        ],
        "taskIds": [
          "TASK-006"
        ]
      }
    ],
    "screens": [
      {
        "id": "SCR-001",
        "name": "Booking Calendar",
        "route": "/calendar",
        "purpose": "Week view of appointments by staff.",
        "requirementIds": [
          "REQ-001"
        ],
        "userFlowNextIds": [
          "SCR-002"
        ],
        "wireframe": {
          "layout": "calendar",
          "components": [
            {
              "id": "cmp-SCR-001-appbar",
              "type": "appbar",
              "label": "Booking Calendar",
              "requirementIds": [
                "REQ-001"
              ]
            },
            {
              "id": "cmp-SCR-001-body",
              "type": "calendar",
              "label": "This week",
              "requirementIds": [
                "REQ-001"
              ],
              "sampleRows": [
                [
                  "Tue 10:00",
                  "Maya · Cut & style",
                  "Booked"
                ],
                [
                  "Tue 11:30",
                  "Jordan · Color",
                  "Booked"
                ],
                [
                  "Wed 14:00",
                  "Sam · Blowout",
                  "Open"
                ]
              ]
            },
            {
              "id": "cmp-SCR-001-cta",
              "type": "primary-button",
              "label": "New booking",
              "requirementIds": [
                "REQ-001"
              ]
            }
          ],
          "states": [
            "default",
            "loading",
            "empty",
            "error"
          ]
        }
      },
      {
        "id": "SCR-002",
        "name": "Client CRM",
        "route": "/clients/:id",
        "purpose": "Client history, notes, and preferences.",
        "requirementIds": [
          "REQ-002"
        ],
        "userFlowNextIds": [
          "SCR-003",
          "SCR-001"
        ],
        "wireframe": {
          "layout": "stack",
          "components": [
            {
              "id": "cmp-SCR-002-appbar",
              "type": "appbar",
              "label": "Client CRM",
              "requirementIds": [
                "REQ-002"
              ]
            },
            {
              "id": "cmp-SCR-002-body",
              "type": "card",
              "label": "Client notes",
              "requirementIds": [
                "REQ-002"
              ],
              "sampleRows": [
                [
                  "Maya Chen",
                  "Prefers low heat · Gold",
                  "Active"
                ],
                [
                  "Last visit Tue",
                  "Tip 18%",
                  "Confirmed"
                ]
              ]
            },
            {
              "id": "cmp-SCR-002-cta",
              "type": "primary-button",
              "label": "Save note",
              "requirementIds": [
                "REQ-002"
              ]
            }
          ],
          "states": [
            "default",
            "loading",
            "empty",
            "error"
          ]
        }
      },
      {
        "id": "SCR-003",
        "name": "Service Menu",
        "route": "/services",
        "purpose": "Manage services, durations, and prices.",
        "requirementIds": [
          "REQ-003"
        ],
        "userFlowNextIds": [
          "SCR-004",
          "SCR-001"
        ],
        "wireframe": {
          "layout": "stack",
          "components": [
            {
              "id": "cmp-SCR-003-appbar",
              "type": "appbar",
              "label": "Service Menu",
              "requirementIds": [
                "REQ-003"
              ]
            },
            {
              "id": "cmp-SCR-003-body",
              "type": "table",
              "label": "Services",
              "requirementIds": [
                "REQ-003"
              ],
              "sampleRows": [
                [
                  "Cut & style",
                  "45 min · $68",
                  "Active"
                ],
                [
                  "Color gloss",
                  "90 min · $145",
                  "Active"
                ],
                [
                  "Blowout",
                  "30 min · $42",
                  "Active"
                ]
              ]
            },
            {
              "id": "cmp-SCR-003-cta",
              "type": "primary-button",
              "label": "Add service",
              "requirementIds": [
                "REQ-003"
              ]
            }
          ],
          "states": [
            "default",
            "loading",
            "empty",
            "error"
          ]
        }
      },
      {
        "id": "SCR-004",
        "name": "Staff Schedule",
        "route": "/staff/schedule",
        "purpose": "Set staff hours and room assignments.",
        "requirementIds": [
          "REQ-004"
        ],
        "userFlowNextIds": [
          "SCR-005",
          "SCR-001"
        ],
        "wireframe": {
          "layout": "stack",
          "components": [
            {
              "id": "cmp-SCR-004-appbar",
              "type": "appbar",
              "label": "Staff Schedule",
              "requirementIds": [
                "REQ-004"
              ]
            },
            {
              "id": "cmp-SCR-004-body",
              "type": "table",
              "label": "Staff hours",
              "requirementIds": [
                "REQ-004"
              ],
              "sampleRows": [
                [
                  "Alex · Chair 1",
                  "Tue–Sat 10–6",
                  "Published"
                ],
                [
                  "Riley · Chair 2",
                  "Wed–Sun 11–7",
                  "Published"
                ],
                [
                  "Room B",
                  "Color station",
                  "Open"
                ]
              ]
            },
            {
              "id": "cmp-SCR-004-cta",
              "type": "primary-button",
              "label": "Publish schedule",
              "requirementIds": [
                "REQ-004"
              ]
            }
          ],
          "states": [
            "default",
            "loading",
            "empty",
            "error"
          ]
        }
      },
      {
        "id": "SCR-005",
        "name": "Checkout & Tips",
        "route": "/checkout/:visitId",
        "purpose": "Collect deposit balance and tips.",
        "requirementIds": [
          "REQ-005"
        ],
        "userFlowNextIds": [
          "SCR-001"
        ],
        "wireframe": {
          "layout": "stack",
          "components": [
            {
              "id": "cmp-SCR-005-appbar",
              "type": "appbar",
              "label": "Checkout & Tips",
              "requirementIds": [
                "REQ-005"
              ]
            },
            {
              "id": "cmp-SCR-005-body",
              "type": "form",
              "label": "Collect deposit balance and tips.",
              "requirementIds": [
                "REQ-005"
              ],
              "example": "Balance $42 · tip 18%"
            },
            {
              "id": "cmp-SCR-005-cta",
              "type": "primary-button",
              "label": "Charge card",
              "requirementIds": [
                "REQ-005"
              ]
            }
          ],
          "states": [
            "default",
            "loading",
            "empty",
            "error"
          ]
        }
      }
    ],
    "architecture": {
      "summary": "GlowDesk booking CRM for clinics and salons.",
      "nodes": [
        {
          "id": "node-web",
          "label": "GlowDesk Web",
          "layer": "client",
          "tech": "React/Web",
          "description": "GlowDesk Web (client) for GlowDesk"
        },
        {
          "id": "node-api",
          "label": "Booking API",
          "layer": "backend",
          "tech": "Node API",
          "description": "Booking API (backend) for GlowDesk"
        },
        {
          "id": "node-db",
          "label": "Postgres",
          "layer": "data",
          "tech": "Postgres",
          "description": "Postgres (data) for GlowDesk"
        },
        {
          "id": "node-stripe",
          "label": "Stripe",
          "layer": "external",
          "tech": "3rd-party",
          "description": "Stripe (external) for GlowDesk"
        },
        {
          "id": "node-twilio",
          "label": "Twilio SMS",
          "layer": "external",
          "tech": "3rd-party",
          "description": "Twilio SMS (external) for GlowDesk"
        }
      ],
      "edges": [
        {
          "from": "node-web",
          "to": "node-api",
          "protocol": "HTTPS/JSON",
          "label": "Booking API"
        },
        {
          "from": "node-api",
          "to": "node-db",
          "protocol": "SQL",
          "label": "Appointments"
        },
        {
          "from": "node-api",
          "to": "node-stripe",
          "protocol": "HTTPS",
          "label": "Deposits"
        },
        {
          "from": "node-api",
          "to": "node-twilio",
          "protocol": "HTTPS",
          "label": "Reminders"
        }
      ],
      "dataModels": [
        {
          "name": "Appointment",
          "fields": [
            "id",
            "clientId",
            "staffId",
            "serviceId",
            "startsAt",
            "status"
          ],
          "relations": [
            "belongs to Client",
            "belongs to Staff"
          ]
        },
        {
          "name": "Client",
          "fields": [
            "id",
            "name",
            "phone",
            "email",
            "notes"
          ],
          "relations": [
            "has many Appointment"
          ]
        },
        {
          "name": "Service",
          "fields": [
            "id",
            "name",
            "durationMin",
            "price",
            "active"
          ],
          "relations": [
            "has many Appointment"
          ]
        },
        {
          "name": "StaffMember",
          "fields": [
            "id",
            "name",
            "role",
            "roomId"
          ],
          "relations": [
            "has many Appointment"
          ]
        }
      ]
    },
    "apiContract": {
      "basePath": "/api/glowdesk/v1",
      "authScheme": "bearer",
      "endpoints": [
        {
          "id": "API-001",
          "method": "GET",
          "path": "/availability",
          "summary": "List bookable slots",
          "requirementIds": [
            "REQ-001"
          ],
          "requestSchema": {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              }
            }
          },
          "responseSchema": {
            "type": "object",
            "properties": {
              "ok": {
                "type": "boolean"
              }
            }
          }
        },
        {
          "id": "API-002",
          "method": "POST",
          "path": "/appointments",
          "summary": "Create an appointment",
          "requirementIds": [
            "REQ-002"
          ],
          "requestSchema": {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              }
            }
          },
          "responseSchema": {
            "type": "object",
            "properties": {
              "ok": {
                "type": "boolean"
              }
            }
          }
        },
        {
          "id": "API-003",
          "method": "GET",
          "path": "/clients/:id",
          "summary": "Fetch client CRM profile",
          "requirementIds": [
            "REQ-003"
          ],
          "requestSchema": {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              }
            }
          },
          "responseSchema": {
            "type": "object",
            "properties": {
              "ok": {
                "type": "boolean"
              }
            }
          }
        },
        {
          "id": "API-004",
          "method": "PUT",
          "path": "/services/:id",
          "summary": "Update a service menu item",
          "requirementIds": [
            "REQ-004"
          ],
          "requestSchema": {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              }
            }
          },
          "responseSchema": {
            "type": "object",
            "properties": {
              "ok": {
                "type": "boolean"
              }
            }
          }
        },
        {
          "id": "API-005",
          "method": "PUT",
          "path": "/staff/:id/schedule",
          "summary": "Publish staff schedule",
          "requirementIds": [
            "REQ-005"
          ],
          "requestSchema": {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              }
            }
          },
          "responseSchema": {
            "type": "object",
            "properties": {
              "ok": {
                "type": "boolean"
              }
            }
          }
        },
        {
          "id": "API-006",
          "method": "POST",
          "path": "/checkout/:visitId/charge",
          "summary": "Collect deposit or tip",
          "requirementIds": [
            "REQ-006"
          ],
          "requestSchema": {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              }
            }
          },
          "responseSchema": {
            "type": "object",
            "properties": {
              "ok": {
                "type": "boolean"
              }
            }
          }
        }
      ]
    },
    "tasks": [
      {
        "id": "TASK-001",
        "title": "Availability + booking API",
        "description": "Slot engine and booking create.",
        "requirementIds": [
          "REQ-001"
        ],
        "screenIds": [
          "SCR-001"
        ],
        "apiIds": [
          "API-001"
        ],
        "estimate": "2d",
        "agentPrompt": "Implement GlowDesk availability and appointments APIs.",
        "status": "in_progress"
      },
      {
        "id": "TASK-002",
        "title": "Client CRM screen",
        "description": "History and notes UI.",
        "requirementIds": [
          "REQ-002"
        ],
        "screenIds": [
          "SCR-002"
        ],
        "apiIds": [
          "API-002"
        ],
        "estimate": "2d",
        "agentPrompt": "Build client CRM on SCR-002 using API-003.",
        "status": "todo"
      },
      {
        "id": "TASK-003",
        "title": "Service menu admin",
        "description": "CRUD for services and durations.",
        "requirementIds": [
          "REQ-003"
        ],
        "screenIds": [
          "SCR-003"
        ],
        "apiIds": [
          "API-003"
        ],
        "estimate": "2d",
        "agentPrompt": "Ship service menu admin wired to API-004.",
        "status": "todo"
      },
      {
        "id": "TASK-004",
        "title": "Staff schedule board",
        "description": "Hours and room assignment.",
        "requirementIds": [
          "REQ-004"
        ],
        "screenIds": [
          "SCR-004"
        ],
        "apiIds": [
          "API-004"
        ],
        "estimate": "2d",
        "agentPrompt": "Implement staff schedule with conflict checks.",
        "status": "todo"
      },
      {
        "id": "TASK-005",
        "title": "Checkout deposits & tips",
        "description": "Stripe deposit and tip capture.",
        "requirementIds": [
          "REQ-005"
        ],
        "screenIds": [
          "SCR-005"
        ],
        "apiIds": [
          "API-005"
        ],
        "estimate": "2d",
        "agentPrompt": "Build checkout flow with API-006 and Stripe.",
        "status": "todo"
      },
      {
        "id": "TASK-006",
        "title": "Reminder worker",
        "description": "24h/2h SMS and email reminders.",
        "requirementIds": [
          "REQ-006"
        ],
        "screenIds": [
          "SCR-005"
        ],
        "apiIds": [
          "API-006"
        ],
        "estimate": "2d",
        "agentPrompt": "Add reminder worker using Twilio + email.",
        "status": "todo"
      }
    ],
    "integrations": [
      {
        "id": "INT-001",
        "name": "Stripe",
        "purpose": "Collect deposits and tips securely."
      },
      {
        "id": "INT-002",
        "name": "Twilio SMS",
        "purpose": "Send booking confirmations and reminders."
      },
      {
        "id": "INT-003",
        "name": "Google Calendar",
        "purpose": "Optional staff calendar sync."
      }
    ],
    "goToMarket": {
      "positioning": "The booking CRM clinics and salons switch to when Instagram DMs stop scaling.",
      "icp": {
        "title": "Independent clinics & salons (2–20 staff)",
        "firmographics": [
          "Local service businesses",
          "High no-show pain",
          "Card deposits desired"
        ],
        "buyerPersona": "Owner-operator who still books clients and manages the front desk"
      },
      "acquisitionChannels": [
        "Instagram ads to salon owners",
        "Partnerships with beauty coaches",
        "Local Facebook groups for clinic owners"
      ],
      "seoGeoKeywordThemes": [
        "salon booking software",
        "medspa appointment CRM",
        "clinic deposit booking system",
        "GEO: salon scheduling app"
      ],
      "launchChecklist": [
        {
          "phase": "Step 1 — Launch prep",
          "goals": [
            "Ship booking demo"
          ],
          "tactics": [
            "Record calendar walkthrough",
            "Prepare SMS reminder templates",
            "List 15 pilot clinics"
          ]
        },
        {
          "phase": "Step 2 — Demand",
          "goals": [
            "Book 10 pilot installs"
          ],
          "tactics": [
            "Beauty coach intros",
            "Instagram demo reels",
            "Founder office hours"
          ]
        },
        {
          "phase": "Step 3 — Convert",
          "goals": [
            "Convert pilots to paid"
          ],
          "tactics": [
            "Show no-show reduction report",
            "Offer white-glove import",
            "Publish before/after case study"
          ]
        }
      ],
      "contentPillars": [
        "No-show reduction playbooks",
        "Front-desk automation stories",
        "Deposit etiquette for clinics"
      ]
    }
  },
  {
    "id": "mathtrack",
    "schemaVersion": "2.0",
    "title": "MathTrack",
    "tagline": "Online Academy & Parent Portal",
    "category": "EdTech / Academy",
    "defaultView": "brief_map",
    "brief": {
      "problem": "Tutoring academies juggle spreadsheets for lessons, homework, and parent updates — progress stays invisible until report-card panic.",
      "targetUsers": "Online tutoring academies and math coaches serving 50–500 students with parents who want weekly visibility.",
      "valueProposition": "MathTrack gives students a lesson player, teachers a homework inbox, and parents a clear progress portal.",
      "coreGoals": [
        "Student dashboard with next lesson",
        "Interactive lesson player",
        "Homework inbox with rubric feedback",
        "Parent portal with weekly digest",
        "Progress reports by skill strand"
      ],
      "nonGoals": [
        "Full SIS / district gradebook replacement",
        "Live video conferencing suite",
        "Marketplace of third-party tutors"
      ],
      "successMetrics": [
        "Weekly parent portal open rate ≥60%",
        "Homework on-time rate ≥75% by week 4",
        "Teacher grading time down 30%"
      ]
    },
    "requirements": [
      {
        "id": "REQ-001",
        "title": "Student dashboard",
        "description": "Students see next lesson, streak, and due homework.",
        "priority": "must",
        "state": "ready",
        "acceptanceCriteria": [
          "Next lesson is one click away",
          "Due items sorted by date"
        ],
        "screenIds": [
          "SCR-001"
        ],
        "apiIds": [
          "API-001"
        ],
        "taskIds": [
          "TASK-001"
        ]
      },
      {
        "id": "REQ-002",
        "title": "Lesson player",
        "description": "Play sequenced lesson content with checks.",
        "priority": "must",
        "state": "ready",
        "acceptanceCriteria": [
          "Progress saved per section",
          "Exit and resume works"
        ],
        "screenIds": [
          "SCR-002"
        ],
        "apiIds": [
          "API-002"
        ],
        "taskIds": [
          "TASK-002"
        ]
      },
      {
        "id": "REQ-003",
        "title": "Homework inbox",
        "description": "Teachers review submissions with rubrics.",
        "priority": "must",
        "state": "ready",
        "acceptanceCriteria": [
          "Rubric scores save",
          "Feedback visible to student"
        ],
        "screenIds": [
          "SCR-003"
        ],
        "apiIds": [
          "API-003"
        ],
        "taskIds": [
          "TASK-003"
        ]
      },
      {
        "id": "REQ-004",
        "title": "Parent portal",
        "description": "Parents see attendance, scores, and digests.",
        "priority": "must",
        "state": "ready",
        "acceptanceCriteria": [
          "Weekly email digest",
          "No edit access for parents"
        ],
        "screenIds": [
          "SCR-004"
        ],
        "apiIds": [
          "API-004"
        ],
        "taskIds": [
          "TASK-004"
        ]
      },
      {
        "id": "REQ-005",
        "title": "Progress reports",
        "description": "Skill-strand reports for coaches and parents.",
        "priority": "must",
        "state": "ready",
        "acceptanceCriteria": [
          "Reports export to PDF",
          "Filter by date range"
        ],
        "screenIds": [
          "SCR-005"
        ],
        "apiIds": [
          "API-005"
        ],
        "taskIds": [
          "TASK-005"
        ]
      },
      {
        "id": "REQ-006",
        "title": "Class roster & seats",
        "description": "Admins manage cohorts and seats.",
        "priority": "must",
        "state": "ready",
        "acceptanceCriteria": [
          "Invite by email",
          "Seat limits enforced"
        ],
        "screenIds": [
          "SCR-005"
        ],
        "apiIds": [
          "API-006"
        ],
        "taskIds": [
          "TASK-006"
        ]
      }
    ],
    "screens": [
      {
        "id": "SCR-001",
        "name": "Student Dashboard",
        "route": "/student",
        "purpose": "Next lesson, streak, and due homework.",
        "requirementIds": [
          "REQ-001"
        ],
        "userFlowNextIds": [
          "SCR-002"
        ],
        "wireframe": {
          "layout": "stack",
          "components": [
            {
              "id": "cmp-SCR-001-appbar",
              "type": "appbar",
              "label": "Student Dashboard",
              "requirementIds": [
                "REQ-001"
              ]
            },
            {
              "id": "cmp-SCR-001-body",
              "type": "metrics",
              "label": "Lesson · Streak · Homework",
              "requirementIds": [
                "REQ-001"
              ],
              "sampleRows": [
                [
                  "Next: Fractions review",
                  "Due Thu",
                  "Open"
                ],
                [
                  "8-day streak",
                  "3 homework due",
                  "Active"
                ]
              ]
            },
            {
              "id": "cmp-SCR-001-cta",
              "type": "primary-button",
              "label": "Start lesson",
              "requirementIds": [
                "REQ-001"
              ]
            }
          ],
          "states": [
            "default",
            "loading",
            "empty",
            "error"
          ]
        }
      },
      {
        "id": "SCR-002",
        "name": "Lesson Player",
        "route": "/lessons/:id",
        "purpose": "Sequenced lesson content with checks.",
        "requirementIds": [
          "REQ-002"
        ],
        "userFlowNextIds": [
          "SCR-003",
          "SCR-001"
        ],
        "wireframe": {
          "layout": "stack",
          "components": [
            {
              "id": "cmp-SCR-002-appbar",
              "type": "appbar",
              "label": "Lesson Player",
              "requirementIds": [
                "REQ-002"
              ]
            },
            {
              "id": "cmp-SCR-002-body",
              "type": "card",
              "label": "Lesson steps",
              "requirementIds": [
                "REQ-002"
              ],
              "sampleRows": [
                [
                  "Warm-up quiz",
                  "4 questions",
                  "Done"
                ],
                [
                  "Worked example",
                  "Video 3 min",
                  "Open"
                ],
                [
                  "Check for understanding",
                  "2 prompts",
                  "Locked"
                ]
              ]
            },
            {
              "id": "cmp-SCR-002-cta",
              "type": "primary-button",
              "label": "Mark complete",
              "requirementIds": [
                "REQ-002"
              ]
            }
          ],
          "states": [
            "default",
            "loading",
            "empty",
            "error"
          ]
        }
      },
      {
        "id": "SCR-003",
        "name": "Homework Inbox",
        "route": "/teacher/inbox",
        "purpose": "Review submissions with rubrics.",
        "requirementIds": [
          "REQ-003"
        ],
        "userFlowNextIds": [
          "SCR-004",
          "SCR-001"
        ],
        "wireframe": {
          "layout": "stack",
          "components": [
            {
              "id": "cmp-SCR-003-appbar",
              "type": "appbar",
              "label": "Homework Inbox",
              "requirementIds": [
                "REQ-003"
              ]
            },
            {
              "id": "cmp-SCR-003-body",
              "type": "table",
              "label": "Submissions",
              "requirementIds": [
                "REQ-003"
              ],
              "sampleRows": [
                [
                  "Avery · Fractions set B",
                  "Submitted Mon",
                  "Needs review"
                ],
                [
                  "Sam · Word problems",
                  "Submitted Tue",
                  "Needs review"
                ],
                [
                  "Jordan · Exit ticket",
                  "Draft",
                  "Open"
                ]
              ]
            },
            {
              "id": "cmp-SCR-003-cta",
              "type": "primary-button",
              "label": "Submit feedback",
              "requirementIds": [
                "REQ-003"
              ]
            }
          ],
          "states": [
            "default",
            "loading",
            "empty",
            "error"
          ]
        }
      },
      {
        "id": "SCR-004",
        "name": "Parent Portal",
        "route": "/parent",
        "purpose": "Weekly progress and attendance.",
        "requirementIds": [
          "REQ-004"
        ],
        "userFlowNextIds": [
          "SCR-005",
          "SCR-001"
        ],
        "wireframe": {
          "layout": "stack",
          "components": [
            {
              "id": "cmp-SCR-004-appbar",
              "type": "appbar",
              "label": "Parent Portal",
              "requirementIds": [
                "REQ-004"
              ]
            },
            {
              "id": "cmp-SCR-004-body",
              "type": "card",
              "label": "Weekly digest",
              "requirementIds": [
                "REQ-004"
              ],
              "sampleRows": [
                [
                  "Attendance",
                  "4 of 4 sessions",
                  "On track"
                ],
                [
                  "Skill growth",
                  "Fractions +12%",
                  "Improving"
                ]
              ]
            },
            {
              "id": "cmp-SCR-004-cta",
              "type": "primary-button",
              "label": "Download digest",
              "requirementIds": [
                "REQ-004"
              ]
            }
          ],
          "states": [
            "default",
            "loading",
            "empty",
            "error"
          ]
        }
      },
      {
        "id": "SCR-005",
        "name": "Progress Reports",
        "route": "/reports/progress",
        "purpose": "Skill-strand charts and PDF export.",
        "requirementIds": [
          "REQ-005"
        ],
        "userFlowNextIds": [
          "SCR-001"
        ],
        "wireframe": {
          "layout": "stack",
          "components": [
            {
              "id": "cmp-SCR-005-appbar",
              "type": "appbar",
              "label": "Progress Reports",
              "requirementIds": [
                "REQ-005"
              ]
            },
            {
              "id": "cmp-SCR-005-body",
              "type": "metrics",
              "label": "Skill strands",
              "requirementIds": [
                "REQ-005"
              ],
              "sampleRows": [
                [
                  "Number sense",
                  "82%",
                  "Strong"
                ],
                [
                  "Word problems",
                  "64%",
                  "Growing"
                ],
                [
                  "Geometry intro",
                  "71%",
                  "On track"
                ]
              ]
            },
            {
              "id": "cmp-SCR-005-cta",
              "type": "primary-button",
              "label": "Export PDF",
              "requirementIds": [
                "REQ-005"
              ]
            }
          ],
          "states": [
            "default",
            "loading",
            "empty",
            "error"
          ]
        }
      }
    ],
    "architecture": {
      "summary": "MathTrack academy learning portal for students, teachers, and parents.",
      "nodes": [
        {
          "id": "node-web",
          "label": "MathTrack Web",
          "layer": "client",
          "tech": "React/Web",
          "description": "MathTrack Web (client) for MathTrack"
        },
        {
          "id": "node-api",
          "label": "Academy API",
          "layer": "backend",
          "tech": "Node API",
          "description": "Academy API (backend) for MathTrack"
        },
        {
          "id": "node-db",
          "label": "Postgres",
          "layer": "data",
          "tech": "Postgres",
          "description": "Postgres (data) for MathTrack"
        },
        {
          "id": "node-storage",
          "label": "Lesson media",
          "layer": "data",
          "tech": "Postgres",
          "description": "Lesson media (data) for MathTrack"
        },
        {
          "id": "node-email",
          "label": "Email",
          "layer": "external",
          "tech": "3rd-party",
          "description": "Email (external) for MathTrack"
        }
      ],
      "edges": [
        {
          "from": "node-web",
          "to": "node-api",
          "protocol": "HTTPS/JSON",
          "label": "Academy API"
        },
        {
          "from": "node-api",
          "to": "node-db",
          "protocol": "SQL",
          "label": "Progress"
        },
        {
          "from": "node-api",
          "to": "node-storage",
          "protocol": "HTTPS",
          "label": "Lesson media"
        },
        {
          "from": "node-api",
          "to": "node-email",
          "protocol": "HTTPS",
          "label": "Parent digests"
        }
      ],
      "dataModels": [
        {
          "name": "Student",
          "fields": [
            "id",
            "name",
            "cohortId",
            "streakDays"
          ],
          "relations": [
            "has many LessonProgress",
            "belongs to Cohort"
          ]
        },
        {
          "name": "Lesson",
          "fields": [
            "id",
            "title",
            "strand",
            "durationMin"
          ],
          "relations": [
            "has many LessonProgress"
          ]
        },
        {
          "name": "HomeworkSubmission",
          "fields": [
            "id",
            "studentId",
            "assignmentId",
            "score",
            "feedback"
          ],
          "relations": [
            "belongs to Student"
          ]
        },
        {
          "name": "ParentLink",
          "fields": [
            "id",
            "parentEmail",
            "studentId",
            "digestOptIn"
          ],
          "relations": [
            "belongs to Student"
          ]
        }
      ]
    },
    "apiContract": {
      "basePath": "/api/mathtrack/v1",
      "authScheme": "bearer",
      "endpoints": [
        {
          "id": "API-001",
          "method": "GET",
          "path": "/student/dashboard",
          "summary": "Student home summary",
          "requirementIds": [
            "REQ-001"
          ],
          "requestSchema": {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              }
            }
          },
          "responseSchema": {
            "type": "object",
            "properties": {
              "ok": {
                "type": "boolean"
              }
            }
          }
        },
        {
          "id": "API-002",
          "method": "POST",
          "path": "/lessons/:id/progress",
          "summary": "Save lesson progress",
          "requirementIds": [
            "REQ-002"
          ],
          "requestSchema": {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              }
            }
          },
          "responseSchema": {
            "type": "object",
            "properties": {
              "ok": {
                "type": "boolean"
              }
            }
          }
        },
        {
          "id": "API-003",
          "method": "GET",
          "path": "/teacher/inbox",
          "summary": "List homework submissions",
          "requirementIds": [
            "REQ-003"
          ],
          "requestSchema": {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              }
            }
          },
          "responseSchema": {
            "type": "object",
            "properties": {
              "ok": {
                "type": "boolean"
              }
            }
          }
        },
        {
          "id": "API-004",
          "method": "POST",
          "path": "/homework/:id/feedback",
          "summary": "Submit rubric feedback",
          "requirementIds": [
            "REQ-004"
          ],
          "requestSchema": {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              }
            }
          },
          "responseSchema": {
            "type": "object",
            "properties": {
              "ok": {
                "type": "boolean"
              }
            }
          }
        },
        {
          "id": "API-005",
          "method": "GET",
          "path": "/parent/digest",
          "summary": "Parent weekly digest",
          "requirementIds": [
            "REQ-005"
          ],
          "requestSchema": {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              }
            }
          },
          "responseSchema": {
            "type": "object",
            "properties": {
              "ok": {
                "type": "boolean"
              }
            }
          }
        },
        {
          "id": "API-006",
          "method": "GET",
          "path": "/reports/progress",
          "summary": "Skill progress report",
          "requirementIds": [
            "REQ-006"
          ],
          "requestSchema": {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              }
            }
          },
          "responseSchema": {
            "type": "object",
            "properties": {
              "ok": {
                "type": "boolean"
              }
            }
          }
        }
      ]
    },
    "tasks": [
      {
        "id": "TASK-001",
        "title": "Student dashboard API",
        "description": "Next lesson and due items.",
        "requirementIds": [
          "REQ-001"
        ],
        "screenIds": [
          "SCR-001"
        ],
        "apiIds": [
          "API-001"
        ],
        "estimate": "2d",
        "agentPrompt": "Implement MathTrack student dashboard API-001.",
        "status": "in_progress"
      },
      {
        "id": "TASK-002",
        "title": "Lesson player progress",
        "description": "Resume and section checks.",
        "requirementIds": [
          "REQ-002"
        ],
        "screenIds": [
          "SCR-002"
        ],
        "apiIds": [
          "API-002"
        ],
        "estimate": "2d",
        "agentPrompt": "Build lesson player with API-002 progress saves.",
        "status": "todo"
      },
      {
        "id": "TASK-003",
        "title": "Teacher homework inbox",
        "description": "Rubric scoring UI.",
        "requirementIds": [
          "REQ-003"
        ],
        "screenIds": [
          "SCR-003"
        ],
        "apiIds": [
          "API-003"
        ],
        "estimate": "2d",
        "agentPrompt": "Ship homework inbox and feedback APIs.",
        "status": "todo"
      },
      {
        "id": "TASK-004",
        "title": "Parent portal digest",
        "description": "Read-only portal + email.",
        "requirementIds": [
          "REQ-004"
        ],
        "screenIds": [
          "SCR-004"
        ],
        "apiIds": [
          "API-004"
        ],
        "estimate": "2d",
        "agentPrompt": "Implement parent portal and digest email.",
        "status": "todo"
      },
      {
        "id": "TASK-005",
        "title": "Progress report export",
        "description": "Skill charts and PDF.",
        "requirementIds": [
          "REQ-005"
        ],
        "screenIds": [
          "SCR-005"
        ],
        "apiIds": [
          "API-005"
        ],
        "estimate": "2d",
        "agentPrompt": "Build progress reports with PDF export.",
        "status": "todo"
      },
      {
        "id": "TASK-006",
        "title": "Roster & seat invites",
        "description": "Admin cohort management.",
        "requirementIds": [
          "REQ-006"
        ],
        "screenIds": [
          "SCR-005"
        ],
        "apiIds": [
          "API-006"
        ],
        "estimate": "2d",
        "agentPrompt": "Add roster invites with seat limits.",
        "status": "todo"
      }
    ],
    "integrations": [
      {
        "id": "INT-001",
        "name": "Zoom",
        "purpose": "Optional live session links inside lessons."
      },
      {
        "id": "INT-002",
        "name": "SendGrid",
        "purpose": "Parent weekly digest emails."
      },
      {
        "id": "INT-003",
        "name": "Google Drive",
        "purpose": "Teacher upload of worksheets."
      }
    ],
    "goToMarket": {
      "positioning": "The online academy OS that keeps students learning and parents informed without spreadsheet chaos.",
      "icp": {
        "title": "Tutoring academies (50–500 students)",
        "firmographics": [
          "Math/STEM focus",
          "Parent-paid tuition",
          "Distributed teachers"
        ],
        "buyerPersona": "Academy founder or head of academics owning retention"
      },
      "acquisitionChannels": [
        "EdTech founder communities",
        "Partnerships with curriculum coaches",
        "SEO for tutoring parent portal software"
      ],
      "seoGeoKeywordThemes": [
        "tutoring parent portal software",
        "online academy homework inbox",
        "math tutoring progress reports",
        "GEO: academy LMS for tutors"
      ],
      "launchChecklist": [
        {
          "phase": "Step 1 — Launch prep",
          "goals": [
            "Ship parent digest demo"
          ],
          "tactics": [
            "Record student→parent walkthrough",
            "Import sample cohort",
            "Draft pricing page"
          ]
        },
        {
          "phase": "Step 2 — Demand",
          "goals": [
            "Run 8 academy pilots"
          ],
          "tactics": [
            "Coach partner intros",
            "Webinar for academy owners",
            "Publish homework inbox demo"
          ]
        },
        {
          "phase": "Step 3 — Convert",
          "goals": [
            "Convert pilots to annual"
          ],
          "tactics": [
            "Show retention metrics",
            "Offer migration help",
            "Case study with one academy"
          ]
        }
      ],
      "contentPillars": [
        "Parent communication without noise",
        "Teacher grading time savers",
        "Skill-strand progress storytelling"
      ]
    }
  },
  {
    "id": "clientsprint",
    "schemaVersion": "2.0",
    "title": "ClientSprint",
    "tagline": "Agency Discovery & Sign-Off Portal",
    "category": "Agency / Client Portal",
    "defaultView": "brief_map",
    "brief": {
      "problem": "Agencies lose weeks in email threads during discovery, proposals, and creative sign-off — scope creeps before kickoff.",
      "targetUsers": "Boutique digital agencies (5–40 people) running discovery and design sign-off with non-technical clients.",
      "valueProposition": "ClientSprint gives agencies a client portal for intake, discovery boards, proposals, and irrevocable sign-off gates.",
      "coreGoals": [
        "Client intake questionnaire",
        "Discovery board shared with clients",
        "Proposal review with comments",
        "Sign-off gate with audit trail",
        "Delivery hub for kickoff assets"
      ],
      "nonGoals": [
        "Full project management suite",
        "Time tracking and payroll",
        "Public freelance marketplace"
      ],
      "successMetrics": [
        "Median discovery-to-sign-off under 10 days",
        "≥80% of proposals commented inside the portal",
        "Zero disputed sign-offs after gate ships"
      ]
    },
    "requirements": [
      {
        "id": "REQ-001",
        "title": "Client intake form",
        "description": "Structured intake with brand and goals.",
        "priority": "must",
        "state": "ready",
        "acceptanceCriteria": [
          "Required fields validated",
          "PDF export for kickoff"
        ],
        "screenIds": [
          "SCR-001"
        ],
        "apiIds": [
          "API-001"
        ],
        "taskIds": [
          "TASK-001"
        ]
      },
      {
        "id": "REQ-002",
        "title": "Discovery board",
        "description": "Shared board of insights and opportunities.",
        "priority": "must",
        "state": "ready",
        "acceptanceCriteria": [
          "Client can comment",
          "Items map to proposal sections"
        ],
        "screenIds": [
          "SCR-002"
        ],
        "apiIds": [
          "API-002"
        ],
        "taskIds": [
          "TASK-002"
        ]
      },
      {
        "id": "REQ-003",
        "title": "Proposal review",
        "description": "Versioned proposals with inline comments.",
        "priority": "must",
        "state": "ready",
        "acceptanceCriteria": [
          "Version history kept",
          "Unresolved comments block sign-off"
        ],
        "screenIds": [
          "SCR-003"
        ],
        "apiIds": [
          "API-003"
        ],
        "taskIds": [
          "TASK-003"
        ]
      },
      {
        "id": "REQ-004",
        "title": "Sign-off gate",
        "description": "Irrevocable approval with identity audit.",
        "priority": "must",
        "state": "ready",
        "acceptanceCriteria": [
          "Signer email verified",
          "Timestamp + IP stored"
        ],
        "screenIds": [
          "SCR-004"
        ],
        "apiIds": [
          "API-004"
        ],
        "taskIds": [
          "TASK-004"
        ]
      },
      {
        "id": "REQ-005",
        "title": "Delivery hub",
        "description": "Kickoff assets after sign-off.",
        "priority": "must",
        "state": "ready",
        "acceptanceCriteria": [
          "Assets unlock after gate",
          "Agency can revoke access"
        ],
        "screenIds": [
          "SCR-005"
        ],
        "apiIds": [
          "API-005"
        ],
        "taskIds": [
          "TASK-005"
        ]
      },
      {
        "id": "REQ-006",
        "title": "Agency pipeline view",
        "description": "Internal view of deals by stage.",
        "priority": "must",
        "state": "ready",
        "acceptanceCriteria": [
          "Stages: Intake→Discovery→Proposal→Signed",
          "Filters by owner"
        ],
        "screenIds": [
          "SCR-005"
        ],
        "apiIds": [
          "API-006"
        ],
        "taskIds": [
          "TASK-006"
        ]
      }
    ],
    "screens": [
      {
        "id": "SCR-001",
        "name": "Client Intake",
        "route": "/intake/:token",
        "purpose": "Structured intake questionnaire for new clients.",
        "requirementIds": [
          "REQ-001"
        ],
        "userFlowNextIds": [
          "SCR-002"
        ],
        "wireframe": {
          "layout": "stack",
          "components": [
            {
              "id": "cmp-SCR-001-appbar",
              "type": "appbar",
              "label": "Client Intake",
              "requirementIds": [
                "REQ-001"
              ]
            },
            {
              "id": "cmp-SCR-001-body",
              "type": "form",
              "label": "Structured intake questionnaire for new clients.",
              "requirementIds": [
                "REQ-001"
              ],
              "example": "Northwind Studio · website rebuild · May start"
            },
            {
              "id": "cmp-SCR-001-cta",
              "type": "primary-button",
              "label": "Submit intake",
              "requirementIds": [
                "REQ-001"
              ]
            }
          ],
          "states": [
            "default",
            "loading",
            "empty",
            "error"
          ]
        }
      },
      {
        "id": "SCR-002",
        "name": "Discovery Board",
        "route": "/discovery/:projectId",
        "purpose": "Shared insights and opportunities board.",
        "requirementIds": [
          "REQ-002"
        ],
        "userFlowNextIds": [
          "SCR-003",
          "SCR-001"
        ],
        "wireframe": {
          "layout": "kanban-columns",
          "components": [
            {
              "id": "cmp-SCR-002-appbar",
              "type": "appbar",
              "label": "Discovery Board",
              "requirementIds": [
                "REQ-002"
              ]
            },
            {
              "id": "cmp-SCR-002-body",
              "type": "kanban",
              "label": "Discovery board",
              "requirementIds": [
                "REQ-002"
              ],
              "sampleRows": [
                [
                  "Checkout drop-off",
                  "From analytics",
                  "Insight"
                ],
                [
                  "Need brand kit",
                  "Client request",
                  "Open"
                ],
                [
                  "Upsell SMS reminders",
                  "Workshop idea",
                  "Opportunity"
                ]
              ]
            },
            {
              "id": "cmp-SCR-002-cta",
              "type": "primary-button",
              "label": "Add insight",
              "requirementIds": [
                "REQ-002"
              ]
            }
          ],
          "states": [
            "default",
            "loading",
            "empty",
            "error"
          ]
        }
      },
      {
        "id": "SCR-003",
        "name": "Proposal Review",
        "route": "/proposals/:id",
        "purpose": "Review proposal versions with comments.",
        "requirementIds": [
          "REQ-003"
        ],
        "userFlowNextIds": [
          "SCR-004",
          "SCR-001"
        ],
        "wireframe": {
          "layout": "stack",
          "components": [
            {
              "id": "cmp-SCR-003-appbar",
              "type": "appbar",
              "label": "Proposal Review",
              "requirementIds": [
                "REQ-003"
              ]
            },
            {
              "id": "cmp-SCR-003-body",
              "type": "card",
              "label": "Proposal versions",
              "requirementIds": [
                "REQ-003"
              ],
              "sampleRows": [
                [
                  "v3 Scope + timeline",
                  "Shared Tue",
                  "In review"
                ],
                [
                  "v2 Pricing options",
                  "Comment from Maya",
                  "Open"
                ]
              ]
            },
            {
              "id": "cmp-SCR-003-cta",
              "type": "primary-button",
              "label": "Leave comment",
              "requirementIds": [
                "REQ-003"
              ]
            }
          ],
          "states": [
            "default",
            "loading",
            "empty",
            "error"
          ]
        }
      },
      {
        "id": "SCR-004",
        "name": "Sign-Off Gate",
        "route": "/signoff/:id",
        "purpose": "Approve scope with audit trail.",
        "requirementIds": [
          "REQ-004"
        ],
        "userFlowNextIds": [
          "SCR-005",
          "SCR-001"
        ],
        "wireframe": {
          "layout": "stack",
          "components": [
            {
              "id": "cmp-SCR-004-appbar",
              "type": "appbar",
              "label": "Sign-Off Gate",
              "requirementIds": [
                "REQ-004"
              ]
            },
            {
              "id": "cmp-SCR-004-body",
              "type": "form",
              "label": "Approve scope with audit trail.",
              "requirementIds": [
                "REQ-004"
              ],
              "example": "Approved by Maya Chen · Thu"
            },
            {
              "id": "cmp-SCR-004-cta",
              "type": "primary-button",
              "label": "Approve & sign",
              "requirementIds": [
                "REQ-004"
              ]
            }
          ],
          "states": [
            "default",
            "loading",
            "empty",
            "error"
          ]
        }
      },
      {
        "id": "SCR-005",
        "name": "Delivery Hub",
        "route": "/delivery/:projectId",
        "purpose": "Kickoff assets unlocked after sign-off.",
        "requirementIds": [
          "REQ-005"
        ],
        "userFlowNextIds": [
          "SCR-001"
        ],
        "wireframe": {
          "layout": "stack",
          "components": [
            {
              "id": "cmp-SCR-005-appbar",
              "type": "appbar",
              "label": "Delivery Hub",
              "requirementIds": [
                "REQ-005"
              ]
            },
            {
              "id": "cmp-SCR-005-body",
              "type": "table",
              "label": "Kickoff assets",
              "requirementIds": [
                "REQ-005"
              ],
              "sampleRows": [
                [
                  "Brand kit ZIP",
                  "Unlocked",
                  "Ready"
                ],
                [
                  "Kickoff agenda",
                  "Unlocked",
                  "Ready"
                ],
                [
                  "Access checklist",
                  "Waiting on client",
                  "Pending"
                ]
              ]
            },
            {
              "id": "cmp-SCR-005-cta",
              "type": "primary-button",
              "label": "Download pack",
              "requirementIds": [
                "REQ-005"
              ]
            }
          ],
          "states": [
            "default",
            "loading",
            "empty",
            "error"
          ]
        }
      }
    ],
    "architecture": {
      "summary": "ClientSprint agency portal for discovery through sign-off.",
      "nodes": [
        {
          "id": "node-portal",
          "label": "Client Portal",
          "layer": "client",
          "tech": "React/Web",
          "description": "Client Portal (client) for ClientSprint"
        },
        {
          "id": "node-api",
          "label": "Portal API",
          "layer": "backend",
          "tech": "Node API",
          "description": "Portal API (backend) for ClientSprint"
        },
        {
          "id": "node-db",
          "label": "Postgres",
          "layer": "data",
          "tech": "Postgres",
          "description": "Postgres (data) for ClientSprint"
        },
        {
          "id": "node-storage",
          "label": "Asset storage",
          "layer": "data",
          "tech": "Postgres",
          "description": "Asset storage (data) for ClientSprint"
        },
        {
          "id": "node-email",
          "label": "Email",
          "layer": "external",
          "tech": "3rd-party",
          "description": "Email (external) for ClientSprint"
        }
      ],
      "edges": [
        {
          "from": "node-portal",
          "to": "node-api",
          "protocol": "HTTPS/JSON",
          "label": "Portal API"
        },
        {
          "from": "node-api",
          "to": "node-db",
          "protocol": "SQL",
          "label": "Projects"
        },
        {
          "from": "node-api",
          "to": "node-storage",
          "protocol": "HTTPS",
          "label": "Assets"
        },
        {
          "from": "node-api",
          "to": "node-email",
          "protocol": "HTTPS",
          "label": "Sign-off notices"
        }
      ],
      "dataModels": [
        {
          "name": "Project",
          "fields": [
            "id",
            "agencyId",
            "clientName",
            "stage",
            "ownerId"
          ],
          "relations": [
            "has many Insight",
            "has many Proposal"
          ]
        },
        {
          "name": "Insight",
          "fields": [
            "id",
            "projectId",
            "title",
            "body",
            "status"
          ],
          "relations": [
            "belongs to Project"
          ]
        },
        {
          "name": "Proposal",
          "fields": [
            "id",
            "projectId",
            "version",
            "status"
          ],
          "relations": [
            "has many Comment",
            "belongs to Project"
          ]
        },
        {
          "name": "SignOff",
          "fields": [
            "id",
            "proposalId",
            "signerEmail",
            "signedAt",
            "ip"
          ],
          "relations": [
            "belongs to Proposal"
          ]
        }
      ]
    },
    "apiContract": {
      "basePath": "/api/clientsprint/v1",
      "authScheme": "bearer",
      "endpoints": [
        {
          "id": "API-001",
          "method": "POST",
          "path": "/intake/:token",
          "summary": "Submit client intake",
          "requirementIds": [
            "REQ-001"
          ],
          "requestSchema": {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              }
            }
          },
          "responseSchema": {
            "type": "object",
            "properties": {
              "ok": {
                "type": "boolean"
              }
            }
          }
        },
        {
          "id": "API-002",
          "method": "GET",
          "path": "/discovery/:projectId",
          "summary": "Fetch discovery board",
          "requirementIds": [
            "REQ-002"
          ],
          "requestSchema": {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              }
            }
          },
          "responseSchema": {
            "type": "object",
            "properties": {
              "ok": {
                "type": "boolean"
              }
            }
          }
        },
        {
          "id": "API-003",
          "method": "POST",
          "path": "/proposals/:id/comments",
          "summary": "Add proposal comment",
          "requirementIds": [
            "REQ-003"
          ],
          "requestSchema": {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              }
            }
          },
          "responseSchema": {
            "type": "object",
            "properties": {
              "ok": {
                "type": "boolean"
              }
            }
          }
        },
        {
          "id": "API-004",
          "method": "POST",
          "path": "/signoff/:id/approve",
          "summary": "Record irrevocable sign-off",
          "requirementIds": [
            "REQ-004"
          ],
          "requestSchema": {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              }
            }
          },
          "responseSchema": {
            "type": "object",
            "properties": {
              "ok": {
                "type": "boolean"
              }
            }
          }
        },
        {
          "id": "API-005",
          "method": "GET",
          "path": "/delivery/:projectId",
          "summary": "List delivery hub assets",
          "requirementIds": [
            "REQ-005"
          ],
          "requestSchema": {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              }
            }
          },
          "responseSchema": {
            "type": "object",
            "properties": {
              "ok": {
                "type": "boolean"
              }
            }
          }
        },
        {
          "id": "API-006",
          "method": "GET",
          "path": "/pipeline",
          "summary": "Agency pipeline by stage",
          "requirementIds": [
            "REQ-006"
          ],
          "requestSchema": {
            "type": "object",
            "properties": {
              "id": {
                "type": "string"
              }
            }
          },
          "responseSchema": {
            "type": "object",
            "properties": {
              "ok": {
                "type": "boolean"
              }
            }
          }
        }
      ]
    },
    "tasks": [
      {
        "id": "TASK-001",
        "title": "Intake token flow",
        "description": "Public intake form + PDF export.",
        "requirementIds": [
          "REQ-001"
        ],
        "screenIds": [
          "SCR-001"
        ],
        "apiIds": [
          "API-001"
        ],
        "estimate": "2d",
        "agentPrompt": "Implement ClientSprint intake with API-001.",
        "status": "in_progress"
      },
      {
        "id": "TASK-002",
        "title": "Discovery board sharing",
        "description": "Comments and insight cards.",
        "requirementIds": [
          "REQ-002"
        ],
        "screenIds": [
          "SCR-002"
        ],
        "apiIds": [
          "API-002"
        ],
        "estimate": "2d",
        "agentPrompt": "Build discovery board UI with API-002.",
        "status": "todo"
      },
      {
        "id": "TASK-003",
        "title": "Proposal review versions",
        "description": "Comments that block sign-off.",
        "requirementIds": [
          "REQ-003"
        ],
        "screenIds": [
          "SCR-003"
        ],
        "apiIds": [
          "API-003"
        ],
        "estimate": "2d",
        "agentPrompt": "Ship proposal review and comment API-003.",
        "status": "todo"
      },
      {
        "id": "TASK-004",
        "title": "Sign-off gate audit",
        "description": "Verified signer + timestamp.",
        "requirementIds": [
          "REQ-004"
        ],
        "screenIds": [
          "SCR-004"
        ],
        "apiIds": [
          "API-004"
        ],
        "estimate": "2d",
        "agentPrompt": "Implement sign-off gate with API-004 audit fields.",
        "status": "todo"
      },
      {
        "id": "TASK-005",
        "title": "Delivery hub unlock",
        "description": "Assets after approval.",
        "requirementIds": [
          "REQ-005"
        ],
        "screenIds": [
          "SCR-005"
        ],
        "apiIds": [
          "API-005"
        ],
        "estimate": "2d",
        "agentPrompt": "Build delivery hub gated by sign-off.",
        "status": "todo"
      },
      {
        "id": "TASK-006",
        "title": "Agency pipeline view",
        "description": "Internal stage board.",
        "requirementIds": [
          "REQ-006"
        ],
        "screenIds": [
          "SCR-005"
        ],
        "apiIds": [
          "API-006"
        ],
        "estimate": "2d",
        "agentPrompt": "Add pipeline view consuming API-006.",
        "status": "todo"
      }
    ],
    "integrations": [
      {
        "id": "INT-001",
        "name": "DocuSign",
        "purpose": "Optional legal countersign for enterprise clients."
      },
      {
        "id": "INT-002",
        "name": "Slack",
        "purpose": "Notify agency channels on comments and sign-off."
      },
      {
        "id": "INT-003",
        "name": "Google Drive",
        "purpose": "Attach discovery and delivery assets."
      }
    ],
    "goToMarket": {
      "positioning": "The agency client portal that turns discovery chaos into signed scope — with an audit trail clients trust.",
      "icp": {
        "title": "Boutique digital agencies (5–40 people)",
        "firmographics": [
          "Design/product studios",
          "Retainer + project mix",
          "Non-technical clients"
        ],
        "buyerPersona": "Agency founder or head of delivery owning kickoff quality"
      },
      "acquisitionChannels": [
        "Agency founder communities",
        "Partnerships with freelance PMs",
        "SEO for client sign-off portal"
      ],
      "seoGeoKeywordThemes": [
        "agency client portal software",
        "creative sign-off workflow",
        "discovery board for agencies",
        "GEO: proposal approval portal"
      ],
      "launchChecklist": [
        {
          "phase": "Step 1 — Launch prep",
          "goals": [
            "Ship sign-off demo"
          ],
          "tactics": [
            "Record discovery→sign-off walkthrough",
            "Prepare sample proposal",
            "List 12 pilot agencies"
          ]
        },
        {
          "phase": "Step 2 — Demand",
          "goals": [
            "Run 8 agency pilots"
          ],
          "tactics": [
            "PM partner intros",
            "Indie agency newsletter",
            "Publish sign-off audit explainer"
          ]
        },
        {
          "phase": "Step 3 — Convert",
          "goals": [
            "Convert to annual seats"
          ],
          "tactics": [
            "Show time-to-sign-off metric",
            "Offer migration of open proposals",
            "Case study with one studio"
          ]
        }
      ],
      "contentPillars": [
        "Scope creep prevention stories",
        "Client communication without email chaos",
        "Sign-off audit trails that protect agencies"
      ]
    }
  }
];

export function listSprint10GalleryExamples() {
  return EXAMPLES.map((ex) => (ex && typeof ex === "object" ? { ...ex } : ex));
}

export function getSprint10GalleryExample(id) {
  if (!id) return null;
  const needle = String(id).toLowerCase();
  return EXAMPLES.find((ex) => String(ex.id).toLowerCase() === needle) || null;
}

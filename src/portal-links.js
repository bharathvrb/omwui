// The portal's catalog: every card on the home page and every result in the search palette comes from here.
// Edit this file to add, rename or link tools; no other code needs to change.
//
//   id           unique, lower case (used for pins and recent items in each person's browser)
//   category     one of the category ids below
//   title        short name shown on the card
//   description  one sentence: what you go there to do
//   icon         a Bootstrap Icons class (https://icons.getbootstrap.com), e.g. 'bi-activity'
//   url          https:// address. Leave '' until the address is known: the card shows "Link coming soon".
//   tags         words people may search for (tool names, systems, acronyms)
//   featured     true shows the card large at the top of its category (use for one or two items)
//
// Only https:// addresses open; anything else is treated as not linked yet.
window.OMW_PORTAL = {
    categories: [
        { id: 'apps', label: 'Applications', icon: 'bi-grid-1x2-fill', tone: 'blue',
            description: 'Tools the team builds and runs for Sales Support and operations.' },
        { id: 'monitoring', label: 'Production monitoring', icon: 'bi-activity', tone: 'red',
            description: 'Dashboards, logs, alerts and traces for the production estate.' },
        { id: 'knowledge', label: 'Wiki & knowledge', icon: 'bi-journal-richtext', tone: 'purple',
            description: 'How the platform works, how to support it and how to join the team.' },
        { id: 'engineering', label: 'Engineering', icon: 'bi-code-square', tone: 'green',
            description: 'Code, pipelines, environments and the team board.' },
        { id: 'team', label: 'Team & support', icon: 'bi-people-fill', tone: 'orange',
            description: 'Who is on call, where to talk and how to get access.' }
    ],

    links: [
        // Applications
        { id: 'quote-management', category: 'apps', featured: true,
            title: 'Quote Management', subtitle: 'IndirectUI',
            description: 'Find any OMW indirect quote, see the step it stopped at and why, review customer, sites and contracts, and mark a fixed quote completed.',
            icon: 'bi-file-earmark-richtext', url: '',
            tags: ['IndirectUI', 'QuoteData', 'quotes', 'Sales Support', 'tickets', 'retry'] },

        // Production monitoring
        { id: 'prod-dashboards', category: 'monitoring', featured: true,
            title: 'Production dashboards',
            description: 'Traffic, error rates and latency for every Orion Middleware service, by environment.',
            icon: 'bi-speedometer2', url: '', tags: ['metrics', 'grafana', 'golden signals', 'SLO'] },
        { id: 'log-search', category: 'monitoring',
            title: 'Log search', description: 'Search application logs by tracking ID, quote ID or error code.',
            icon: 'bi-terminal', url: '', tags: ['logs', 'splunk', 'trackingId', 'errors'] },
        { id: 'alerts', category: 'monitoring',
            title: 'Alerts & incidents', description: 'Open alerts, incident history and the escalation policy.',
            icon: 'bi-bell', url: '', tags: ['pagerduty', 'incident', 'alerting', 'on-call'] },
        { id: 'tracing', category: 'monitoring',
            title: 'Tracing & APM', description: 'Follow one request across services and find where the time goes.',
            icon: 'bi-diagram-3', url: '', tags: ['apm', 'traces', 'latency', 'performance'] },
        { id: 'cf-apps', category: 'monitoring',
            title: 'Cloud Foundry apps', description: 'App instances, routes, crashes and recent events per space.',
            icon: 'bi-clouds', url: '', tags: ['cf', 'pcf', 'instances', 'deploy'] },

        // Wiki & knowledge
        { id: 'team-wiki', category: 'knowledge', featured: true,
            title: 'Team wiki', description: 'The home page of the Orion Middleware space: services, owners, decisions and how-tos.',
            icon: 'bi-journal-bookmark-fill', url: '', tags: ['confluence', 'wiki', 'documentation'] },
        { id: 'onboarding', category: 'knowledge',
            title: 'Onboarding guide', description: 'Accounts, access requests, tools and the first-week checklist.',
            icon: 'bi-mortarboard', url: '', tags: ['new joiner', 'access', 'setup'] },
        { id: 'runbooks', category: 'knowledge',
            title: 'Runbooks', description: 'Step-by-step fixes for known production issues, by service.',
            icon: 'bi-life-preserver', url: '', tags: ['support', 'sop', 'troubleshooting', 'L2'] },
        { id: 'architecture', category: 'knowledge',
            title: 'Architecture', description: 'Flows, integrations and the systems Orion Middleware connects.',
            icon: 'bi-bounding-box-circles', url: '', tags: ['design', 'integration', 'flows', 'diagrams'] },
        { id: 'api-catalog', category: 'knowledge',
            title: 'API catalog', description: 'Contracts and Swagger pages for the APIs the team owns and calls.',
            icon: 'bi-braces-asterisk', url: '', tags: ['swagger', 'openapi', 'tmf648', 'contracts'] },
        { id: 'release-notes', category: 'knowledge',
            title: 'Release notes', description: 'What shipped, when, and what changed for support.',
            icon: 'bi-rocket-takeoff', url: '', tags: ['releases', 'changes', 'deployments'] },

        // Engineering
        { id: 'portal-source', category: 'engineering',
            title: 'Portal source', description: 'Code for this portal: links, sign-in, health checks and design.',
            icon: 'bi-github', url: 'https://github.com/bharathvrb/omwui', tags: ['github', 'omwui', 'repository'] },
        { id: 'indirectui-source', category: 'engineering',
            title: 'IndirectUI source', description: 'Code, specs and deployment notes for the Quote Management UI.',
            icon: 'bi-github', url: 'https://github.com/bharathvrb/indirectui', tags: ['github', 'indirectui', 'repository', 'quotes'] },
        { id: 'pipelines', category: 'engineering',
            title: 'CI/CD pipelines', description: 'Builds, test runs and deployments for every service.',
            icon: 'bi-infinity', url: '', tags: ['jenkins', 'concourse', 'build', 'deploy'] },
        { id: 'work-board', category: 'engineering',
            title: 'Work board', description: 'The current sprint, backlog and defects.',
            icon: 'bi-kanban', url: '', tags: ['jira', 'sprint', 'backlog', 'stories'] },
        { id: 'environments', category: 'engineering',
            title: 'Environments', description: 'Base URLs, versions and owners for dev, test and production.',
            icon: 'bi-hdd-stack', url: '', tags: ['dev', 'qa', 'prod', 'urls'] },
        { id: 'mongodb-console', category: 'engineering',
            title: 'MongoDB console', description: 'Clusters, slow queries, backups and alerts for the team\'s databases.',
            icon: 'bi-database', url: '', tags: ['mongodb', 'atlas', 'ops manager', 'compass', 'database', 'db'] },
        { id: 'redis-console', category: 'engineering',
            title: 'Redis console', description: 'Keys, memory, slow log and replication for the team\'s caches.',
            icon: 'bi-lightning-charge', url: '', tags: ['redis', 'cache', 'redis insight', 'elasticache', 'keys'] },

        // Team & support
        { id: 'on-call', category: 'team',
            title: 'On-call schedule', description: 'Who is on call now, next week, and how to reach them.',
            icon: 'bi-telephone-inbound', url: '', tags: ['rota', 'roster', 'support', 'escalation'] },
        { id: 'team-channel', category: 'team',
            title: 'Team channel', description: 'Ask the team, share updates and follow incidents as they happen.',
            icon: 'bi-chat-dots', url: '', tags: ['slack', 'teams', 'chat'] },
        { id: 'team-calendar', category: 'team',
            title: 'Team calendar', description: 'Releases, change freezes, holidays and ceremonies.',
            icon: 'bi-calendar3', url: '', tags: ['calendar', 'leave', 'freeze', 'events'] },
        { id: 'access-requests', category: 'team',
            title: 'Access requests', description: 'Request the groups and tools a new team member needs.',
            icon: 'bi-key', url: '', tags: ['access', 'permissions', 'groups'] }
    ],

    // Shown on the home page as one-tap buttons in the header panel (ids from the list above).
    quickLinks: ['quote-management', 'prod-dashboards', 'team-wiki', 'runbooks'],

    // Team notices on the home page, newest first. date is YYYY-MM-DD. tone: blue, green, orange, red, purple.
    announcements: [
        { date: '2026-12-05', tone: 'blue', icon: 'bi-stars',
            title: 'Welcome to the Orion Middleware portal',
            text: 'One place for the team’s apps, wiki and production health. Star the tools you use every day to keep them at the top.' }
    ]
};

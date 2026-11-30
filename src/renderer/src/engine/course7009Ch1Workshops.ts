import type { WModule } from './workshops'

// Course 7009 (DeltaV Implementation I using DeltaV Operate, v15.LTS Rev 1), Module 1: DeltaV Overview, PDF pages 8..58.

export const COURSE_7009_CHAPTER1: WModule = {
  module: '7009 · Ch 1 DeltaV Overview',
  workshops: [
    {
      id: '7009-ch1-reading',
      title: 'DeltaV Overview (reading), pp 8 to 54 and 58',
      objective: 'Define DeltaV System Architecture, System Capacities, Hardware Components and DeltaV Applications (Module 1 objectives, p 9).',
      note: 'Reference material from Course 7009 (v15.LTS – Rev 1, Module 1): there are no configuration steps on these pages. Tick each topic after reviewing it and finding the matching screen in the trainer.',
      steps: [
        {
          id: '7009-1r-1',
          text: 'System architecture and capacities (pp 11–14): workstations and controllers connect through primary and secondary switches. Maximums: 120 nodes, 100 controllers (simplex or redundant pairs), 65 workstations, 30,000 DSTs, 25,000 SCADA tags; controller DST limits — 750 (MQ/SQ), 1500 (MX/SX), 1536 (SZ), and 100/300/750/1500 (PK).',
          goto: 'explorer'
        },
        {
          id: '7009-1r-2',
          text: 'M-series, S-series, Bussed I/O and Ethernet I/O (pp 15–24): up to 64 local I/O cards; M-series (MQ 48 MB / 750 DSTs, MX 96 MB / 1500 DSTs, 8-wide I/O carrier) and S-series (snap-in silver cards, SQ 48 MB, SX 96 MB, SZ for SIS); FOUNDATION Fieldbus, DeviceNet, Profibus DP, AS-i and Serial bussed cards; Ethernet I/O Card (EIOC: Modbus TCP, Ethernet/IP, IEC 61850 MMS, OPC UA client).',
          goto: 'hardware'
        },
        {
          id: '7009-1r-3',
          text: 'Electronic Marshalling, Distributed CHARMs and Wireless I/O (pp 25–32): CHARM I/O Card (CIOC, max 16 CIOCs/WIOCs per controller), 48/96 CHARM enclosures, baseplates and terminal blocks; Distributed CHARMs (CHARM I/O Gateway and rugged CHARM I/O Block supporting 8 drops of 12 CHARMs); Wireless I/O Card (WIOC, 100 devices per WIOC via Smart Wireless Field Links).',
          goto: 'hardware'
        },
        {
          id: '7009-1r-4',
          text: 'DeltaV PK Controller and Control Network switches (pp 33–37): PK Controller executes modules as fast as 25 ms, supports M-series, S-series, CHARMs, Wireless, Zone 2 Remote I/O and SIS, with built-in IOP Ethernet protocols (Modbus TCP, Ethernet/IP, OPC UA server). Network hardware: DeltaV Smart Switches (MD20/30, FP20, RM100 — required for Electronic Marshalling; Gigabit between switches, 10/100 MB to nodes), Unmanaged switches, Media Converters and Firewall-IPD.'
        },
        {
          id: '7009-1r-5',
          text: 'Workstation types, capacity limits and deployment options (pp 38–43): ProfessionalPLUS (1 per system, configuration database node), Professional (up to 10), Operator / Maintenance / Base (up to 59 combined), Application (up to 20); up to 65 local and 122 remote workstations (7 Remote Data Servers, 15 sessions per RDSH). Deployed on physical Dell workstations/servers, virtualized HCI, or a physical/virtual combination.'
        },
        {
          id: '7009-1r-6',
          text: 'DeltaV common applications (pp 44–54): FlexLock (secure operator vs engineering desktop environments), DeltaV Operate Run (Alarm Banner, Working Area, Button Toolbar; default picture DeltaV) and Configure (System Tree, DeltaV_ToolBox), Configuration Software Suite (DeltaV Explorer and Control Studio), and DeltaV Diagnostics.',
          goto: 'applications'
        }
      ]
    },
    {
      id: '7009-ch1-applications',
      title: 'Workshop – Identifying the DeltaV Applications (pp 55 to 57)',
      objective: 'Use the FlexLock Application, log on to DeltaV as admin123 / admin123, explore the FlexLock options, switch to Windows Desktop, and identify and launch DeltaV Explorer, Control Studio, DeltaV Operate and DeltaV Diagnostics.',
      note: 'Steps 1–3 cover the physical workstation power-up and Windows log-on (tick when read). For Step 4, click Lock Workstation (FlexLock) in the top ribbon (or Open FlexLock below): both the FlexLock bar and the DeltaV Logon dialog open. Log on with Username admin123 and Password admin123 (do not click Windows Desktop before completing DeltaV Logon). In Step 5, left-click the lock icon in the upper-left corner of the FlexLock window to view the FlexLock options. In Step 6, click Windows Desktop in the FlexLock window. In Step 7, launch DeltaV Explorer, Control Studio, DeltaV Operate and DeltaV Diagnostics. Review questions (p 57): (1) Nodes shown in Explorer and Diagnostics — 1 node on the Control Network (PROPLUS), plus CTLR-02F896 under Decommissioned Nodes until Module 2; (2) Default picture of DeltaV Operate — DeltaV (DeltaV.grf).',
      steps: [
        { id: '7009-1a-1', text: 'Step 1. Power up the DeltaV Monitor and Workstation. Not simulated: tick when done.' },
        { id: '7009-1a-2', text: 'Step 2. Logon to Windows using Username: admin123 and Password: admin123. Not simulated: tick when done.' },
        { id: '7009-1a-3', text: 'Step 3. Click OK or press the ENTER key to continue. Two windows appear: FlexLock and DeltaV Logon (bring DeltaV Logon to the front if needed; do not select Windows Desktop until completing the DeltaV log-on). Not simulated: tick when done.' },
        { id: '7009-1a-4', text: 'Step 4. Enter Username admin123 and Password admin123 in the DeltaV Logon window, then click OK or press the ENTER key (click Lock Workstation (FlexLock) in the ribbon to open FlexLock and DeltaV Logon).' },
        { id: '7009-1a-5', text: 'Step 5. Left-click on the upper left corner of the FlexLock application and identify the different FlexLock options (DeltaV Desktop, Windows Desktop, DeltaV Operate, DeltaV Live, DeltaV Logon).' },
        { id: '7009-1a-6', text: 'Step 6. Click Windows Desktop in the FlexLock window.' },
        { id: '7009-1a-7', text: 'Step 7a. Launch DeltaV Explorer — inspect Physical Network (PROPLUS under Control Network and CTLR-02F896 under Decommissioned Nodes).', goto: 'explorer' },
        { id: '7009-1a-8', text: 'Step 7b. Launch Control Studio.', goto: 'studio' },
        { id: '7009-1a-9', text: 'Step 7c. Launch DeltaV Operate — verify the default picture open in Run mode is DeltaV (DeltaV.grf).', goto: 'builder' },
        { id: '7009-1a-10', text: 'Step 7d. Launch DeltaV Diagnostics — compare the nodes shown in Control Network (PROPLUS) and Decommissioned Nodes (CTLR-02F896) with DeltaV Explorer.', goto: 'hardware' }
      ]
    }
  ]
}

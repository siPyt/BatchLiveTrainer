import type { WModule } from './workshops'

// Course 7009 (DeltaV Implementation I using DeltaV Operate, v15.LTS Rev 1), Module 3: DeltaV Control Modules, PDF pages 107..161.

export const COURSE_7009_CHAPTER3: WModule = {
  module: '7009 · Ch 3 DeltaV Control Modules',
  workshops: [
    {
      id: '7009-ch3-reading',
      title: 'DeltaV Control Modules (reading), pp 107 to 117, 124 to 128, 133 to 139, 144 to 146 and 153 to 161',
      objective: 'Define DeltaV Control Module characteristics, Control Studio views, DeltaV Operate (Run & Configure), picture templates, theme color sets, parameter paths, datalinks, text tools and dynamos (Module 3 objectives, p 108).',
      note: 'Reference material from Course 7009 Module 3. Tick each item after reviewing the concepts and locating the matching views in DeltaV Explorer, Control Studio and DeltaV Operate.',
      steps: [
        {
          id: '7009-3r-1',
          text: 'Control Module characteristics & Module Templates (pp 110–111): unique name (≤16 chars, alphanumeric with ≥1 letter, $, - or _), executes control algorithms, flexible size, independently taken OOS, independent scan rate, references Primary/Detail/Faceplate displays, function block scan rate (1–255 scans) and execution order. Templates live under DeltaV Explorer > Library > Module Templates.',
          goto: 'explorer'
        },
        {
          id: '7009-3r-2',
          text: 'DeltaV Control Studio views (pp 112–117): 1 Hierarchy View (contents of FB diagram or SFC), 2 Diagram View (working area for control strategies), 3 Palette View (function blocks, parameters & custom blocks), 4 Parameter View (module or selected FB parameters), 5 Alarm View (pre-defined or user-created alarms).',
          goto: 'studio'
        },
        {
          id: '7009-3r-3',
          text: 'DeltaV Operate Run vs Configure & New Picture templates (pp 124–128): Operate (Run) views and controls the process; Operate (Configure) creates and edits graphics (Work Area, System Tree, DeltaV_Toolbox, Button Bars). Templates: main (1024x768, 4:3), Main1280 (1280x1024, 5:4), Main1680 (1680x1050, 16:10), Main1920 (1920x1080, 16:9).',
          goto: 'builder'
        },
        {
          id: '7009-3r-4',
          text: 'DeltaV_Toolbox & Theme Color Sets (pp 133–134): drawing tools, datalinks, text, color and dynamics. Theme Color Sets (Shades of Silver, Light Blue, Dark Blue, Tan, Dark Gray) provide named colors such as Background, PV Foreground, Data Values and Main Pipe.',
          goto: 'builder'
        },
        {
          id: '7009-3r-5',
          text: 'Parameter Paths, Datalinks & Expression Builder (pp 135–139): syntax Data Server.Module/Block/Parameter.Type_Field (e.g. DVSYS.XV-101/DO1/OUT_D.F_CV; Type F = Floating, A = ASCII; Field CV = Current Value, ST = Status). Datalink options: Source, Data Entry (None / In-Place, Confirm), Error Configuration (Use Error Table — DO NOT USE Current Output), Formatting. Expression Builder tabs: Pictures (not recommended), Globals, Data Servers (OPC), DeltaV.',
          goto: 'builder'
        },
        {
          id: '7009-3r-6',
          text: 'Adding & Modifying Text and Dynamos (pp 144–146, 153–155): place text with the Text button and edit via Property Window, Text Caption Editor, or Font tools. Dynamos group graphic objects (pumps, valves, transmitters); dynamic sets use the Anim suffix (PumpsAnim) alongside AGA, frsAdvCFncblk, frsAdvCFunctions_FB(_Theme), frsFncblk, frsModGrp, frsModules(_HighPerf/_Theme), frsOperatorKeyBoardControls, frsPopups, frsSFCandPhases, frsSIS(_Theme) and frsValves_Xmit.',
          goto: 'builder'
        }
      ]
    },
    {
      id: '7009-ch3-xv101',
      title: 'Workshop – Creating Module XV-101 (pp 118 to 123)',
      objective: 'Copy the DISCRETE module template from the library, configure DI1 (LSO-1 & alarm on 0), add and configure DO1 (XV-1 & Auto mode), assign, save, download, and test XV-101 on-line.',
      note: 'In DeltaV Explorer expand Library > ModuleTemplates > Monitoring and drag DISCRETE onto PLANT_AREA_A, then right-click > Rename to XV-101 and right-click > Open > Open with Control Studio. Control Studio opens with only Common configuration ticked in Filtered by and DISC_ALM disabled at Limit value 1 (slide 113). Double-click Filtered by and tick Quick config. Select DI1, double-click IO_IN > Browse... > LSO-1 > FIELD_VAL_D. In the Alarm View set DISC_ALM Enable = True and Limit value = 0. Drag Discrete Output from the IO palette onto the diagram (adds DO1), select DO1, double-click IO_OUT > Browse... > XV-1 > OUT_D, double-click MODE and set Target = Auto. Click Assign To Node, Properties > Displays > Primary control = Tank101, Save (quick access toolbar), Download (Yes), then On-Line; click DO1, double-click SP_D, set 1 and verify DI1/PV_D becomes 1. Problems are reported in Windows message boxes.',
      steps: [
        { id: '7009-3a-1', text: 'Step 1. From DeltaV Explorer, select Library → Module Templates → Monitoring.', goto: 'explorer' },
        { id: '7009-3a-2', text: 'Step 2. Drag and drop the DISCRETE Module Template from the Library to PLANT_AREA_A.', goto: 'explorer' },
        { id: '7009-3a-3', text: 'Step 3. Rename the module XV-101.', goto: 'explorer' },
        { id: '7009-3a-4', text: 'Step 4. Launch Control Studio (right-click XV-101 → Open → Open with Control Studio).', goto: 'explorer' },
        { id: '7009-3a-5', text: 'Steps 5–6. Double-click Filtered by in the Parameter View; in Parameter Filtering tick Quick config (Common configuration is already ticked) and click OK.', goto: 'studio' },
        { id: '7009-3a-7', text: 'Step 7. Select DI1, double-click IO_IN, click Browse..., double-click LSO-1 then FIELD_VAL_D, and click OK.', goto: 'studio' },
        { id: '7009-3a-8', text: 'Step 8. In the Alarm View set DISC_ALM Enable to True and Limit value to 0 (alarm on a value of 0).', goto: 'studio' },
        { id: '7009-3a-9', text: 'Step 9. Drag and drop a Discrete Output function block (DO1) from the IO palette onto the diagram.', goto: 'studio' },
        { id: '7009-3a-10', text: 'Step 10. Select DO1, double-click IO_OUT, click Browse..., double-click XV-1 then OUT_D, and click OK.', goto: 'studio' },
        { id: '7009-3a-11', text: 'Step 11. Double-click DO1 MODE and in MODE Properties change Target from Cascade to Auto.', goto: 'studio' },
        { id: '7009-3a-12', text: 'Step 12. Click Assign To Node to assign XV-101 to your controller.', goto: 'studio' },
        { id: '7009-3a-13', text: 'Step 13. Click Properties → Displays tab and type Tank101 in Primary control.', goto: 'studio' },
        { id: '7009-3a-14', text: 'Step 14. Click Save to save the module.', goto: 'studio' },
        { id: '7009-3a-15', text: 'Step 15. Click Download to download the module from Control Studio.', goto: 'studio' },
        { id: '7009-3a-16', text: 'Step 16. Click On-Line (Home → Diagram Mode) to open XV-101 in the on-line view.', goto: 'studio' },
        { id: '7009-3a-17', text: 'Steps 17–18. Click DO1, double-click SP_D, set it to 1 and click OK, and verify that DI1/PV_D changes value to 1.', goto: 'studio' }
      ]
    },
    {
      id: '7009-ch3-newpicture',
      title: 'Workshop – Creating a New Picture (pp 129 to 132)',
      objective: 'Create operator display Tank101 from a main template, set its theme background color, remove the template placeholder text, configure Previous/Next navigation, and save.',
      note: 'Click the DeltaV Operate (Run) button on the Explorer toolbar, press Ctrl+W (or WorkSpace > Switch to Configure), click New Picture, select main (or Main1280/Main1680/Main1920) and enter Tank101. Open Edit > Picture..., select Shades of Silver Theme -> Background (or a palette color) and click OK. Click the middle "Template" text and press Delete (or Edit > Delete). Double-click the top-left Previous/Next arrows, set Previous = Ovw_ref.grf and Next = alarmList.grf, click OK, then File > Save.',
      steps: [
        { id: '7009-3b-1', text: 'Step 1. Launch DeltaV Operate (Run) from the DeltaV Explorer toolbar button.', goto: 'explorer' },
        { id: '7009-3b-2', text: 'Step 2. Switch to DeltaV Operate (Configure) by pressing CTRL-W (or WorkSpace → Switch to Configure).', goto: 'builder' },
        { id: '7009-3b-3', text: 'Step 3. Click New Picture on the DeltaV toolbar, select a main template, type Tank101 as Picture Name, and click OK.', goto: 'builder' },
        { id: '7009-3b-4', text: 'Steps 4–5. Select Edit → Picture..., choose a background color (e.g. Shades of Silver Theme → Background), and click OK.', goto: 'builder' },
        { id: '7009-3b-5', text: 'Step 6. Select the text in the middle of the picture ("Template") and delete it.', goto: 'builder' },
        { id: '7009-3b-6', text: 'Steps 7–8. Double-click the Previous/Next buttons, set Previous Picture = Ovw_ref.grf and Next Picture = alarmList.grf, and click OK.', goto: 'builder' },
        { id: '7009-3b-7', text: 'Step 9. Save Tank101.', goto: 'builder' }
      ]
    },
    {
      id: '7009-ch3-datalink',
      title: 'Workshop – Adding a Datalink (pp 140 to 143)',
      objective: 'Use the Datalink Stamper and Parameter Browser to add XV-101/DO1/SP_D.F_CV (In-Place) and XV-101/DI1/PV_D.F_CV (None) to Tank101 and set their colors.',
      note: 'With Tank101 open in Configure, click Datalink Stamper in DeltaV_ToolBox, click … to open Expression Builder, select the DeltaV tab -> Browse DeltaV Control Parameters, browse to XV-101/DO1/SP_D.F_CV, set Data Entry Type = In-Place, click OK and click on Tank101 to stamp it. Stamp a second datalink for XV-101/DI1/PV_D.F_CV with Data Entry = None. Use View > Color Selections... (or Toolbox Color) to set theme colors (e.g. Data Values for SP_D and PV Foreground for PV_D).',
      steps: [
        { id: '7009-3c-1', text: 'Step 1. With picture Tank101 open, click the Datalink Stamper button on DeltaV_ToolBox.', goto: 'builder' },
        { id: '7009-3c-2', text: 'Step 2. Click the ellipsis (…) button in the Datalink dialog to open the Expression Builder.', goto: 'builder' },
        { id: '7009-3c-3', text: 'Step 3. Select the DeltaV tab and click Browse DeltaV Control Parameters.', goto: 'builder' },
        { id: '7009-3c-4', text: 'Steps 4–7. Browse to XV-101/DO1/SP_D.F_CV, change Data Entry Type to In-Place, click OK, and click on Tank101 to place the datalink.', goto: 'builder' },
        { id: '7009-3c-5', text: 'Step 8. Add another datalink for XV-101/DI1/PV_D.F_CV with Data Entry left set to None.', goto: 'builder' },
        { id: '7009-3c-6', text: 'Step 9. Modify the color of the datalinks via View → Color Selections (e.g. Shades of Silver Theme: Data Values & PV Foreground).', goto: 'builder' }
      ]
    },
    {
      id: '7009-ch3-text',
      title: 'Workshop – Creating Text (pp 147 to 152)',
      objective: 'Add static text labels to identify your datalinks and modify their color, captions and font settings.',
      note: 'Click the Text button (A) on DeltaV_ToolBox, click on Tank101, type a label and click outside (place labels for SP and PV). Change text color via the Toolbox Color button (or View > Color Selections...). Edit Caption via View > Property Window, then open Text Caption Editor on DeltaV_ToolBox (Read Caption -> modify -> Write Caption -> Close). Modify font via right-click > Font... and via the Toolbox Font button (or Property Window FontName/FontSize/FontStyle).',
      steps: [
        { id: '7009-3d-1', text: 'Step 1. Click the Text button on DeltaV_ToolBox and place static text labels to identify your datalinks.', goto: 'builder' },
        { id: '7009-3d-2', text: 'Step 2. Modify the color of the text using the Color button on DeltaV_ToolBox (or View → Color Selections).', goto: 'builder' },
        { id: '7009-3d-3', text: 'Step 3. Select a text object, open View → Property Window (or right-click → Property Window), and change its Caption.', goto: 'builder' },
        { id: '7009-3d-4', text: 'Steps 4–5. Click Text Caption Editor on DeltaV_ToolBox, Read Caption / modify text, click Write Caption, and Close.', goto: 'builder' },
        { id: '7009-3d-5', text: 'Step 6. Right-click a text object, select Font..., and modify its font settings.', goto: 'builder' },
        { id: '7009-3d-6', text: 'Step 7. Modify font settings using the Font button on DeltaV_ToolBox (or Property Window FontName/FontSize/FontStyle).', goto: 'builder' }
      ]
    },
    {
      id: '7009-ch3-dynamo',
      title: 'Workshop – Adding a Dynamo (pp 156 to 159)',
      objective: 'Add Valve12 from Valves2.fds to Tank101, link Ovw_ref → Tank101, switch to Run, and verify XV-101 operation, alarm on PV = 0, and Previous/Next navigation.',
      note: 'In System Tree expand Dynamo Sets, double-click Valves2, expand Valves2 and drag Valve12 onto Tank101. Save Tank101 (File > Save) and close it (File > Close). Double-click Ovw_ref under Pictures, double-click its navigation arrows, set Next Picture = Tank101 and Save Ovw_ref. Select Window > Close All, then WorkSpace > Switch to Run. Click Open Main Display -> Tank101 -> OK. Click the XV-101/DO1/SP_D datalink in Run to toggle 0 and 1 (verifying DI1/PV_D matches and XV-101 alarms when PV = 0), and click both Previous and Next navigation arrows.',
      steps: [
        { id: '7009-3e-1', text: 'Step 1. Expand Dynamo Sets in the System Tree and double-click Valves2 to open Valves2.fds.', goto: 'builder' },
        { id: '7009-3e-2', text: 'Step 2. Expand Valves2, select Valve12, and drag it onto Tank101.', goto: 'builder' },
        { id: '7009-3e-3', text: 'Steps 3–4. Save Tank101 and close it via File → Close.', goto: 'builder' },
        { id: '7009-3e-4', text: 'Steps 5–6. Open Ovw_ref, modify Next Picture to Tank101, and save Ovw_ref.', goto: 'builder' },
        { id: '7009-3e-5', text: 'Steps 7–8. Close all open pictures/dynamo sets (Window → Close All) and launch Run (WorkSpace → Switch to Run).', goto: 'builder' },
        { id: '7009-3e-6', text: 'Step 9. Open Tank101 in Run using the Open Main Display button.', goto: 'builder' },
        { id: '7009-3e-7', text: 'Step 10. Click the XV-101 SP_D datalink in Run, enter 1 or 0, and verify DI1/PV_D matches.', goto: 'builder' },
        { id: '7009-3e-8', text: 'Step 11. Verify the alarm on XV-101 when the PV value is 0.', goto: 'alarms' },
        { id: '7009-3e-9', text: 'Step 12. Verify Previous (Ovw_ref) and Next (alarmList) Picture navigation in Run.', goto: 'builder' }
      ]
    }
  ]
}

#ifndef MyAppVersion
  #define MyAppVersion "1.0.0"
#endif

[Setup]
AppId={{7E8F3B52-9A41-4C6D-B8E2-31D94F7A2C10}
AppName=Zentra
AppVersion={#MyAppVersion}
AppVerName=Zentra {#MyAppVersion}
AppPublisher=StephanHunt
AppPublisherURL=https://github.com/StephanHunt/Zentra
AppSupportURL=https://github.com/StephanHunt/Zentra/issues
AppUpdatesURL=https://github.com/StephanHunt/Zentra/releases
PrivilegesRequired=admin
PrivilegesRequiredOverridesAllowed=dialog
DefaultDirName={autopf}\Zentra
DefaultGroupName=Zentra
DisableProgramGroupPage=auto
AllowNoIcons=yes
LicenseFile=..\LICENSE
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
SetupIconFile=..\resources\icons\zentra.ico
UninstallDisplayIcon={app}\Zentra.exe
UninstallDisplayName=Zentra
WizardStyle=modern
WizardImageFile=assets\wizard-sidebar.bmp
WizardSmallImageFile=assets\wizard-small.bmp
Compression=lzma2/fast
SolidCompression=yes
LZMAUseSeparateProcess=yes
LZMANumBlockThreads=1
CloseApplications=yes
RestartApplications=yes
ChangesAssociations=yes
OutputDir=..\out\make\inno
OutputBaseFilename=Zentra-{#MyAppVersion}-Setup
VersionInfoVersion={#MyAppVersion}.0
VersionInfoCompany=StephanHunt
VersionInfoProductName=Zentra
VersionInfoDescription=Zentra Browser Setup

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"
Name: "registerbrowser"; Description: "Register Zentra as a Windows Web Browser (Default Apps)"; GroupDescription: "Windows Integration:"

[Files]
Source: "..\out\Zentra-win32-x64\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\Zentra"; Filename: "{app}\Zentra.exe"; IconFilename: "{app}\resources\icons\zentra.ico"; AppUserModelID: "com.stephanhunt.zentra"
Name: "{autodesktop}\Zentra"; Filename: "{app}\Zentra.exe"; IconFilename: "{app}\resources\icons\zentra.ico"; AppUserModelID: "com.stephanhunt.zentra"; Tasks: desktopicon

[Registry]
; App Paths (allows launching "Zentra" from Win+R)
Root: HKA; Subkey: "Software\Microsoft\Windows\CurrentVersion\App Paths\Zentra.exe"; ValueType: string; ValueName: ""; ValueData: "{app}\Zentra.exe"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Microsoft\Windows\CurrentVersion\App Paths\Zentra.exe"; ValueType: string; ValueName: "Path"; ValueData: "{app}"

; Windows Default Browser registration (http / https)
Root: HKA; Subkey: "Software\RegisteredApplications"; ValueType: string; ValueName: "Zentra"; ValueData: "Software\Clients\StartMenuInternet\Zentra\Capabilities"; Flags: uninsdeletevalue; Tasks: registerbrowser

Root: HKA; Subkey: "Software\Clients\StartMenuInternet\Zentra"; ValueType: string; ValueName: ""; ValueData: "Zentra"; Flags: uninsdeletekey; Tasks: registerbrowser
Root: HKA; Subkey: "Software\Clients\StartMenuInternet\Zentra\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: """{app}\Zentra.exe"",0"; Tasks: registerbrowser
Root: HKA; Subkey: "Software\Clients\StartMenuInternet\Zentra\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\Zentra.exe"""; Tasks: registerbrowser
Root: HKA; Subkey: "Software\Clients\StartMenuInternet\Zentra\Capabilities"; ValueType: string; ValueName: "ApplicationName"; ValueData: "Zentra"; Tasks: registerbrowser
Root: HKA; Subkey: "Software\Clients\StartMenuInternet\Zentra\Capabilities"; ValueType: string; ValueName: "ApplicationDescription"; ValueData: "Private, local-first desktop web browser"; Tasks: registerbrowser
Root: HKA; Subkey: "Software\Clients\StartMenuInternet\Zentra\Capabilities"; ValueType: string; ValueName: "ApplicationIcon"; ValueData: """{app}\Zentra.exe"",0"; Tasks: registerbrowser
Root: HKA; Subkey: "Software\Clients\StartMenuInternet\Zentra\Capabilities\Startmenu"; ValueType: string; ValueName: "StartMenuInternet"; ValueData: "Zentra"; Tasks: registerbrowser
Root: HKA; Subkey: "Software\Clients\StartMenuInternet\Zentra\Capabilities\URLAssociations"; ValueType: string; ValueName: "http"; ValueData: "ZentraHTML"; Tasks: registerbrowser
Root: HKA; Subkey: "Software\Clients\StartMenuInternet\Zentra\Capabilities\URLAssociations"; ValueType: string; ValueName: "https"; ValueData: "ZentraHTML"; Tasks: registerbrowser

Root: HKA; Subkey: "Software\Classes\ZentraHTML"; ValueType: string; ValueName: ""; ValueData: "Zentra Web Link"; Flags: uninsdeletekey; Tasks: registerbrowser
Root: HKA; Subkey: "Software\Classes\ZentraHTML\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: """{app}\Zentra.exe"",0"; Tasks: registerbrowser
Root: HKA; Subkey: "Software\Classes\ZentraHTML\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\Zentra.exe"" -- ""%1"""; Tasks: registerbrowser

[Run]
Filename: "{app}\Zentra.exe"; Description: "{cm:LaunchProgram,Zentra}"; Flags: nowait postinstall skipifsilent

[Code]
procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  ProfileDir: String;
begin
  if (CurUninstallStep = usPostUninstall) and (not UninstallSilent) then
  begin
    ProfileDir := ExpandConstant('{userappdata}\Zentra');
    if DirExists(ProfileDir) then
    begin
      if MsgBox(
        'Do you also want to remove your Zentra profile data (bookmarks, history, settings, and local database)?' + #13#10#13#10 +
        ProfileDir + #13#10#13#10 +
        'Click No to keep your data for future installations.',
        mbConfirmation,
        MB_YESNO or MB_DEFBUTTON2
      ) = IDYES then
      begin
        DelTree(ProfileDir, True, True, True);
      end;
    end;
  end;
end;

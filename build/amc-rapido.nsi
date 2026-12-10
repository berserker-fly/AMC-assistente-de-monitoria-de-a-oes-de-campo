; Instalador de UM CLIQUE do A.M.C: sem perguntas, sem administrador.
; Instala na pasta do usuário, cria os atalhos e abre o programa.
Unicode true
ManifestDPIAware true
SetCompressor /SOLID lzma
SetCompressorDictSize 64
!include "MUI2.nsh"
!include "x64.nsh"

!define APP_NOME "A.M.C"
!define APP_EXE  "A.M.C.exe"
!define APP_ID   "br.com.amc.monitoramentocampo"
!define CHAVE_DESINST "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_ID}"

Name "A.M.C — Assistente de Monitoramento de Campo"
Caption "Instalando o A.M.C..."
OutFile "${SAIDA}"
InstallDir "$LOCALAPPDATA\Programs\A.M.C"
RequestExecutionLevel user
BrandingText "A.M.C"
AutoCloseWindow true
ShowInstDetails nevershow
ShowUninstDetails nevershow
VIProductVersion "${VERSAO}.0"
VIAddVersionKey /LANG=1046 "ProductName" "A.M.C"
VIAddVersionKey /LANG=1046 "FileDescription" "Instalar o A.M.C"
VIAddVersionKey /LANG=1046 "FileVersion" "${VERSAO}"
VIAddVersionKey /LANG=1046 "ProductVersion" "${VERSAO}"
VIAddVersionKey /LANG=1046 "CompanyName" "A.M.C"
VIAddVersionKey /LANG=1046 "LegalCopyright" "A.M.C"

!define MUI_ICON   "${RAIZ}\build\icon.ico"
!define MUI_UNICON "${RAIZ}\build\icon.ico"
!define MUI_INSTFILESPAGE_FINISHHEADER_TEXT "Pronto!"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "PortugueseBR"

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "O A.M.C precisa do Windows 10 ou 11 de 64 bits."
    Abort
  ${EndIf}
FunctionEnd

Section "A.M.C"
  nsExec::Exec 'taskkill /F /T /IM "${APP_EXE}"'
  Sleep 500
  SetOutPath "$INSTDIR"
  File /r "${ORIGEM}\*.*"
  File "/oname=amc.ico" "${RAIZ}\build\icon.ico"
  CreateShortCut "$DESKTOP\A.M.C.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\amc.ico" 0
  CreateDirectory "$SMPROGRAMS\A.M.C"
  CreateShortCut "$SMPROGRAMS\A.M.C\A.M.C.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\amc.ico" 0
  CreateShortCut "$SMPROGRAMS\A.M.C\Desinstalar A.M.C.lnk" "$INSTDIR\Desinstalar.exe" "" "$INSTDIR\amc.ico" 0
  WriteUninstaller "$INSTDIR\Desinstalar.exe"
  WriteRegStr HKCU "${CHAVE_DESINST}" "DisplayName" "A.M.C — Assistente de Monitoramento de Campo"
  WriteRegStr HKCU "${CHAVE_DESINST}" "DisplayVersion" "${VERSAO}"
  WriteRegStr HKCU "${CHAVE_DESINST}" "Publisher" "A.M.C"
  WriteRegStr HKCU "${CHAVE_DESINST}" "DisplayIcon" "$INSTDIR\amc.ico"
  WriteRegStr HKCU "${CHAVE_DESINST}" "UninstallString" '"$INSTDIR\Desinstalar.exe"'
  WriteRegDWORD HKCU "${CHAVE_DESINST}" "NoModify" 1
  WriteRegDWORD HKCU "${CHAVE_DESINST}" "NoRepair" 1
SectionEnd

Function .onInstSuccess
  Exec '"$INSTDIR\${APP_EXE}"'
FunctionEnd

Section "Uninstall"
  nsExec::Exec 'taskkill /F /T /IM "${APP_EXE}"'
  Sleep 500
  Delete "$DESKTOP\A.M.C.lnk"
  RMDir /r "$SMPROGRAMS\A.M.C"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "A.M.C"
  DeleteRegKey HKCU "${CHAVE_DESINST}"
  RMDir /r "$INSTDIR"
  ; o banco de dados (%APPDATA%\A.M.C) é mantido
SectionEnd

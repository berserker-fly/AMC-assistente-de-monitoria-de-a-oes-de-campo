; ─────────────────────────────────────────────────────────────────────────────
;  Instalador Windows do A.M.C — Assistente de Monitoramento de Campo
;  Compilado por build/gerar-instalador.js (makensis). Empacota dist/win-unpacked.
; ─────────────────────────────────────────────────────────────────────────────
Unicode true
ManifestDPIAware true
SetCompressor /SOLID lzma
SetCompressorDictSize 64

!include "MUI2.nsh"
!include "FileFunc.nsh"
!include "x64.nsh"

!define APP_NOME      "A.M.C"
!define APP_NOME_LONGO "A.M.C — Assistente de Monitoramento de Campo"
!define APP_EXE       "A.M.C.exe"
!define APP_ID        "br.com.amc.monitoramentocampo"
!define EDITOR        "A.M.C"
!define CHAVE_DESINST "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_ID}"
; VERSAO, ORIGEM, SAIDA, RAIZ são definidos na linha de comando

Name "${APP_NOME_LONGO}"
Caption "Instalação do ${APP_NOME} ${VERSAO}"
OutFile "${SAIDA}"
InstallDir "$PROGRAMFILES64\${APP_NOME}"
InstallDirRegKey HKLM "Software\${APP_ID}" "PastaInstalacao"
RequestExecutionLevel admin
BrandingText "${APP_NOME_LONGO}"
VIProductVersion "${VERSAO}.0"
VIAddVersionKey /LANG=1046 "ProductName" "${APP_NOME}"
VIAddVersionKey /LANG=1046 "FileDescription" "Instalador do ${APP_NOME_LONGO}"
VIAddVersionKey /LANG=1046 "FileVersion" "${VERSAO}"
VIAddVersionKey /LANG=1046 "ProductVersion" "${VERSAO}"
VIAddVersionKey /LANG=1046 "CompanyName" "${EDITOR}"
VIAddVersionKey /LANG=1046 "LegalCopyright" "${APP_NOME_LONGO}"

!define MUI_ICON   "${RAIZ}\build\icon.ico"
!define MUI_UNICON "${RAIZ}\build\icon.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Bem-vindo ao ${APP_NOME}"
!define MUI_WELCOMEPAGE_TEXT "Este assistente vai instalar o ${APP_NOME_LONGO} ${VERSAO}.$\r$\n$\r$\nO programa inclui o SERVIDOR do A.M.C: este computador guardará o banco de dados e atenderá os celulares dos técnicos e os demais computadores da rede.$\r$\n$\r$\nRecomenda-se instalar no computador do escritório que fica ligado durante o expediente.$\r$\n$\r$\nClique em Avançar para continuar."
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APP_EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "Abrir o ${APP_NOME} agora"
!define MUI_FINISHPAGE_TEXT "O ${APP_NOME} foi instalado.$\r$\n$\r$\nPrimeiro acesso: usuário Administrador, PIN 1234 (troque em Configurações).$\r$\n$\r$\nPara conectar os celulares, abra Importar / Exportar no A.M.C e leia o QR code."

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_LICENSE "${RAIZ}\build\licenca.txt"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_COMPONENTS
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "PortugueseBR"

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "O ${APP_NOME} requer Windows 64 bits (Windows 10 ou superior)."
    Abort
  ${EndIf}
  SetRegView 64
FunctionEnd

Function un.onInit
  SetRegView 64
FunctionEnd

!macro FecharApp
  DetailPrint "Encerrando o ${APP_NOME}, se estiver aberto..."
  nsExec::Exec 'taskkill /F /T /IM "${APP_EXE}"'
  Sleep 800
!macroend

Section "!${APP_NOME} (aplicativo + servidor)" SecApp
  SectionIn RO
  !insertmacro FecharApp
  SetOutPath "$INSTDIR"
  File /r "${ORIGEM}\*.*"
  File "/oname=amc.ico" "${RAIZ}\build\icon.ico"

  SetShellVarContext all
  CreateDirectory "$SMPROGRAMS\${APP_NOME}"
  CreateShortCut "$SMPROGRAMS\${APP_NOME}\${APP_NOME}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\amc.ico" 0 SW_SHOWNORMAL "" "${APP_NOME_LONGO}"
  CreateShortCut "$SMPROGRAMS\${APP_NOME}\Desinstalar ${APP_NOME}.lnk" "$INSTDIR\Desinstalar.exe" "" "$INSTDIR\amc.ico" 0

  WriteUninstaller "$INSTDIR\Desinstalar.exe"
  WriteRegStr HKLM "Software\${APP_ID}" "PastaInstalacao" "$INSTDIR"
  WriteRegStr HKLM "${CHAVE_DESINST}" "DisplayName" "${APP_NOME_LONGO}"
  WriteRegStr HKLM "${CHAVE_DESINST}" "DisplayVersion" "${VERSAO}"
  WriteRegStr HKLM "${CHAVE_DESINST}" "Publisher" "${EDITOR}"
  WriteRegStr HKLM "${CHAVE_DESINST}" "DisplayIcon" "$INSTDIR\amc.ico"
  WriteRegStr HKLM "${CHAVE_DESINST}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKLM "${CHAVE_DESINST}" "UninstallString" '"$INSTDIR\Desinstalar.exe"'
  WriteRegStr HKLM "${CHAVE_DESINST}" "QuietUninstallString" '"$INSTDIR\Desinstalar.exe" /S'
  WriteRegDWORD HKLM "${CHAVE_DESINST}" "NoModify" 1
  WriteRegDWORD HKLM "${CHAVE_DESINST}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKLM "${CHAVE_DESINST}" "EstimatedSize" "$0"
SectionEnd

Section "Atalho na Área de Trabalho" SecDesktop
  SetShellVarContext all
  CreateShortCut "$DESKTOP\${APP_NOME}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\amc.ico" 0 SW_SHOWNORMAL "" "${APP_NOME_LONGO}"
SectionEnd

Section "Liberar no Firewall (celulares da rede)" SecFirewall
  DetailPrint "Liberando as portas 8787-8797 no Firewall do Windows (redes privadas)..."
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="A.M.C Servidor"'
  nsExec::ExecToLog 'netsh advfirewall firewall add rule name="A.M.C Servidor" dir=in action=allow protocol=TCP localport=8787-8797 profile=private,domain program="$INSTDIR\${APP_EXE}"'
SectionEnd

Section /o "Iniciar com o Windows (servidor sempre ligado)" SecAutostart
  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Run" "${APP_NOME}" '"$INSTDIR\${APP_EXE}" --oculto'
SectionEnd

LangString DESC_App ${LANG_PORTUGUESEBR} "O programa A.M.C com o servidor e o banco de dados embutidos (obrigatório)."
LangString DESC_Desktop ${LANG_PORTUGUESEBR} "Cria um ícone do A.M.C na Área de Trabalho."
LangString DESC_Firewall ${LANG_PORTUGUESEBR} "Permite que celulares e outros computadores do Wi-Fi do escritório acessem o servidor."
LangString DESC_Autostart ${LANG_PORTUGUESEBR} "Abre o servidor minimizado na bandeja quando o Windows inicia, para os técnicos nunca ficarem sem acesso."
!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${SecApp} $(DESC_App)
  !insertmacro MUI_DESCRIPTION_TEXT ${SecDesktop} $(DESC_Desktop)
  !insertmacro MUI_DESCRIPTION_TEXT ${SecFirewall} $(DESC_Firewall)
  !insertmacro MUI_DESCRIPTION_TEXT ${SecAutostart} $(DESC_Autostart)
!insertmacro MUI_FUNCTION_DESCRIPTION_END

; ── Desinstalação ──
Section "un.${APP_NOME}" UnSecApp
  SectionIn RO
  !insertmacro FecharApp
  SetShellVarContext all
  Delete "$DESKTOP\${APP_NOME}.lnk"
  RMDir /r "$SMPROGRAMS\${APP_NOME}"
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="A.M.C Servidor"'
  DeleteRegValue HKLM "Software\Microsoft\Windows\CurrentVersion\Run" "${APP_NOME}"
  DeleteRegKey HKLM "${CHAVE_DESINST}"
  DeleteRegKey HKLM "Software\${APP_ID}"
  RMDir /r "$INSTDIR"
SectionEnd

Section /o "un.Apagar também o banco de dados e backups" UnSecDados
  SetShellVarContext current
  MessageBox MB_YESNO|MB_ICONEXCLAMATION "ATENÇÃO: isto apaga definitivamente todas as OS, auditorias, ocorrências e backups guardados neste computador ($APPDATA\${APP_NOME}).$\r$\n$\r$\nConfirma?" IDYES apagar
  Goto fim
  apagar:
    RMDir /r "$APPDATA\${APP_NOME}"
  fim:
SectionEnd

LangString DESC_UnApp ${LANG_PORTUGUESEBR} "Remove o programa. O banco de dados é mantido."
LangString DESC_UnDados ${LANG_PORTUGUESEBR} "Apaga também o banco de dados e os backups deste computador (irreversível)."
!insertmacro MUI_UNFUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${UnSecApp} $(DESC_UnApp)
  !insertmacro MUI_DESCRIPTION_TEXT ${UnSecDados} $(DESC_UnDados)
!insertmacro MUI_UNFUNCTION_DESCRIPTION_END

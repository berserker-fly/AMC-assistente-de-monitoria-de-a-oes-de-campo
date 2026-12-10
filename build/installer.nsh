; Regras extras do instalador Windows (NSIS) do A.M.C
; Libera a porta do servidor no Firewall do Windows para que os celulares da rede consigam acessar.
!macro customInstall
  DetailPrint "Liberando o A.M.C no Firewall do Windows (porta 8787)..."
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="A.M.C Servidor"'
  nsExec::ExecToLog 'netsh advfirewall firewall add rule name="A.M.C Servidor" dir=in action=allow protocol=TCP localport=8787-8797 profile=private,domain'
!macroend

!macro customUnInstall
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="A.M.C Servidor"'
!macroend

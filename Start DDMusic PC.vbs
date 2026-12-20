' تشغيل DDMusic PC بدون نافذة أوامر
Set fso = CreateObject("Scripting.FileSystemObject")
base = fso.GetParentFolderName(WScript.ScriptFullName)
Set sh = CreateObject("WScript.Shell")
sh.Run """" & base & "\node_modules\electron\dist\electron.exe"" """ & base & """", 1, False

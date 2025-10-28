const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  openDevTools: () => ipcRenderer.send('open-devtools'),
  platform: () => process.platform,
  getUserProfile: () => ipcRenderer.sendSync('user:get'),
  saveUserProfile: (userData) => ipcRenderer.sendSync('user:save', userData),
  deleteUserProfile: () => ipcRenderer.sendSync('user:delete')
});

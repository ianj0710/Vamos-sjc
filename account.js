'use strict';
async function connectAccounts(config) {
  const base = 'https://www.gstatic.com/firebasejs/13.3.0/';
  const [firebase, identity, firestore] = await Promise.all(
    ['app', 'auth', 'firestore'].map(name => import(base + 'firebase-' + name + '.js'))
  );
  const app = firebase.initializeApp(config);
  const auth = identity.getAuth(app);
  await identity.setPersistence(auth, identity.browserSessionPersistence);
  await auth.authStateReady();
  const db = firestore.getFirestore(app);
  const user = auth.currentUser;
  const reference = user && firestore.doc(db, 'vivaWorkspaces', user.uid);
  const provider = new identity.GoogleAuthProvider();
  provider.setCustomParameters({prompt: 'select_account'});
  // Reload on identity change so a different account always starts with a fresh workspace.
  identity.onAuthStateChanged(auth, next => {
    if ((next?.uid || null) !== (user?.uid || null)) location.reload();
  });
  return {
    user, db, firestore,
    signIn: () => identity.signInWithPopup(auth, provider),
    signOut: () => identity.signOut(auth),
    async classroomToken(){
      const classroomProvider=new identity.GoogleAuthProvider();
      for(const scope of ['courses.readonly','rosters.readonly'])
        classroomProvider.addScope('https://www.googleapis.com/auth/classroom.'+scope);
      classroomProvider.setCustomParameters({login_hint:user.email});
      const result=await identity.reauthenticateWithPopup(user,classroomProvider);
      const token=identity.GoogleAuthProvider.credentialFromResult(result)?.accessToken;
      if(!token)throw Error('Google Classroom permission was not granted.');
      return token;
    },
    async load() {
      const snapshot = await firestore.getDocFromServer(reference);
      return snapshot.exists() ? snapshot.data() : {state:null,revision:0};
    },
    async save(state, expectedRevision) {
      return firestore.runTransaction(db, async transaction => {
        const snapshot = await transaction.get(reference);
        const current = snapshot.exists() ? snapshot.data().revision : 0;
        if (expectedRevision !== current) throw new Error('Another tab or device saved changes. Reload before editing again.');
        const revision = current + 1;
        transaction.set(reference, {state,revision});
        return revision;
      });
    }
  };
}

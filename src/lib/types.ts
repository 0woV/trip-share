export interface Room {
  id: string; code: string; title: string
  start_date: string; end_date: string; created_by: string | null
}
export interface Member { user_id: string; nickname: string }
export interface Place {
  id: string; room_id: string; day: number; position: number
  name: string; address: string; lat: number; lng: number
  google_place_id: string | null; note: string
  /** 예: "🍽️ 식당". 정하지 않았으면 비어 있습니다. */
  kind?: string
}
export type NewPlace = Omit<Place, 'id' | 'room_id' | 'position'>
export interface Memo {
  id: string; room_id: string; body: string; pinned: boolean
  author: string; updated_at: string
}
export interface Folder { id: string; room_id: string; name: string }
export interface TripFile {
  id: string; room_id: string; folder_id: string | null; name: string
  path: string; mime: string; size: number; uploader: string; created_at: string
}
export interface Bundle {
  room: Room; members: Member[]; places: Place[]
  memos: Memo[]; folders: Folder[]; files: TripFile[]
}
export interface Backend {
  demo: boolean
  /** 로그인(익명)까지 마치고 내 사용자 ID를 돌려줍니다. */
  init(): Promise<string>
  /** 로그인한 이메일. 가입하지 않고 쓰는 중이면 null */
  email(): Promise<string | null>
  /** 지금 쓰던 계정에 이메일과 비밀번호를 붙입니다. 사용자 ID와 여행이 그대로 유지됩니다. */
  signUp(email: string, password: string): Promise<void>
  /** 가입하지 않고 쓰던 여행이 있으면 로그인한 계정으로 옮깁니다. */
  signIn(email: string, password: string): Promise<void>
  signOut(): Promise<void>
  myRooms(): Promise<Room[]>
  createRoom(title: string, start: string, end: string, nickname: string): Promise<Room>
  joinRoom(code: string, nickname: string): Promise<Room>
  /** 방이 없거나 멤버가 아니면 null */
  load(roomId: string): Promise<Bundle | null>
  updateRoom(roomId: string, patch: Pick<Room, 'title' | 'start_date' | 'end_date'>): Promise<void>
  deleteRoom(roomId: string): Promise<void>
  leaveRoom(roomId: string): Promise<void>
  /** 방장만 할 수 있고, 초대코드도 새로 바뀝니다. */
  kickMember(roomId: string, userId: string): Promise<void>
  addPlace(roomId: string, place: NewPlace, position: number): Promise<void>
  updatePlace(roomId: string, id: string, patch: Partial<Pick<Place, 'name' | 'note' | 'kind' | 'day' | 'position'>>): Promise<void>
  deletePlace(roomId: string, id: string): Promise<void>
  reorder(roomId: string, day: number, ids: string[]): Promise<void>
  addMemo(roomId: string, body: string, author: string): Promise<void>
  updateMemo(roomId: string, id: string, patch: Partial<Pick<Memo, 'body' | 'pinned' | 'author'>>): Promise<void>
  deleteMemo(roomId: string, id: string): Promise<void>
  addFolder(roomId: string, name: string): Promise<void>
  renameFolder(roomId: string, id: string, name: string): Promise<void>
  deleteFolder(roomId: string, id: string): Promise<void>
  uploadFile(roomId: string, folderId: string | null, file: File, mime: string, uploader: string): Promise<void>
  updateFile(roomId: string, id: string, patch: Partial<Pick<TripFile, 'name' | 'folder_id'>>): Promise<void>
  deleteFile(file: TripFile): Promise<void>
  fileUrl(file: TripFile): Promise<string>
  /** 다른 사람이 바꾸면 onChange 가 불립니다. */
  subscribe(roomId: string, onChange: () => void): () => void
}

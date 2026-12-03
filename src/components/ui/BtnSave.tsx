import React from 'react'
import { Button } from './button'
import { LoadingSpinner } from './loading-spinner'
import { CoursEdt } from '../admin/edt-cours-dialog'
type TBtnS = {
    enregistrer(): Promise<void>
    busy: boolean
    newData: CoursEdt | null
}
const BtnSave = ({enregistrer, busy, newData}: TBtnS) => {
  return (
    <Button onClick={enregistrer} disabled={busy} className="w-[150px]" >
        {busy
        ? <LoadingSpinner className="h-64 w-full" label="Enregistrement" />
        : newData
            ? "Enregistrer"
            : "Placer le cours"}
    </Button>
  )
}

export default BtnSave
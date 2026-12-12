export type RegistrationOrigin="manager"|"worker"|"unknown";
export type OriginEntry={id:string;legacy_ref?:string|null;created_by?:string|null;device_id?:string|null;client_mutation_id?:string|null};
/** Never infer registration origin from the viewer or payment method. */
export function registrationOrigin(row:OriginEntry,workerReceipt:boolean,insertActor:string|null,managerMember:boolean):RegistrationOrigin{
 if(workerReceipt)return "worker";
 if(row.legacy_ref||row.device_id||!row.client_mutation_id||!row.created_by)return "unknown";
 return managerMember&&insertActor===row.created_by?"manager":"unknown";
}

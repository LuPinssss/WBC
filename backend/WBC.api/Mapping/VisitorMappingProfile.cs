using AutoMapper;
using WBC.api.Models.Entities;
using WBC.api.Models.DTOs;

namespace WBC.api.Mapping;

public class VisitorMappingProfile : Profile
{
    public VisitorMappingProfile()
    {
        CreateMap<visitor, VisitorResponseDto>()
            .ForMember(dest => dest.Email,
                opt => opt.MapFrom(src => src.User != null ? src.User.Email : null))
            .ForMember(dest => dest.IsActive,
                opt => opt.MapFrom(src => src.User != null ? src.User.IsActive : null))
            .ForMember(dest => dest.RejectionReason,
                opt => opt.Ignore());

        CreateMap<CreateVisitorDto, visitor>()
            .ForMember(dest => dest.VerificationStatus,
                opt => opt.MapFrom(src => "Pending"))
            .ForMember(dest => dest.CreatedAt,
                opt => opt.Ignore())
            .ForMember(dest => dest.VisitorID,
                opt => opt.Ignore())
            .ForMember(dest => dest.User,
                opt => opt.Ignore())
            .ForMember(dest => dest.visitappointments,
                opt => opt.Ignore());

        CreateMap<UpdateVisitorDto, visitor>()
            .ForMember(dest => dest.VisitorID,
                opt => opt.Ignore())
            .ForMember(dest => dest.UserID,
                opt => opt.Ignore())
            .ForMember(dest => dest.VerificationStatus,
                opt => opt.Ignore())
            .ForMember(dest => dest.CreatedAt,
                opt => opt.Ignore())
            .ForMember(dest => dest.User,
                opt => opt.Ignore())
            .ForMember(dest => dest.visitappointments,
                opt => opt.Ignore());
    }
}
